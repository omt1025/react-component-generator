import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

const encoder = new TextEncoder();

function controlledStream(onCancel?: () => void) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      onCancel?.();
    },
  });
  return {
    body,
    push: (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)),
    pushRaw: (text: string) => controller.enqueue(encoder.encode(text)),
    pushBytes: (bytes: Uint8Array) => controller.enqueue(bytes),
    close: () => controller.close(),
  };
}

describe('useComponentGenerator 스트리밍', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('/api/generate/stream으로 요청한다', async () => {
    const stream = controlledStream();
    const fetchMock = vi.fn(async () => new Response(stream.body));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]).toEqual([
      '/api/generate/stream',
      expect.objectContaining({ method: 'POST' }),
    ]);
    stream.push({ type: 'done', code: 'render(<b/>)' });
    stream.close();
  });

  it('delta를 받을 때마다 streaming.code에 누적한다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'delta', text: 'const A' });
    await waitFor(() => expect(result.current.streaming).toEqual({ prompt: '버튼', code: 'const A' }));

    stream.push({ type: 'delta', text: ' = 1;' });
    await waitFor(() => expect(result.current.streaming?.code).toBe('const A = 1;'));

    stream.push({ type: 'done', code: 'const A = 1;' });
    stream.close();
  });

  it('done 이벤트를 받으면 컴포넌트를 추가하고 streaming을 비운다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'delta', text: 'partial' });
    stream.push({ type: 'done', code: 'render(<b/>)' });
    stream.close();

    await waitFor(() => expect(result.current.components).toHaveLength(1));
    expect(result.current.components[0].code).toBe('render(<b/>)');
    expect(result.current.components[0].prompt).toBe('버튼');
    expect(result.current.streaming).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('error 이벤트를 받으면 에러를 표시하고 컴포넌트를 추가하지 않는다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'delta', text: 'partial' });
    stream.push({ type: 'error', error: '코드가 잘렸습니다' });
    stream.close();

    await waitFor(() => expect(result.current.error).toBe('코드가 잘렸습니다'));
    expect(result.current.components).toHaveLength(0);
    expect(result.current.streaming).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('HTTP 에러 응답이면 data.error를 표시한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'API key is required' }, { status: 400 })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('버튼', undefined, 'google');
    });

    expect(result.current.error).toBe('API key is required');
    expect(result.current.components).toHaveLength(0);
    expect(result.current.isLoading).toBe(false);
  });

  it('done의 코드가 비어 있으면 컴포넌트를 저장하지 않고 에러로 처리한다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'done', code: '  ' });
    stream.close();

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.components).toHaveLength(0);
  });

  it('언마운트하면 진행 중인 요청을 취소한다', async () => {
    const stream = controlledStream();
    const fetchMock = vi.fn(async (...args: [string, RequestInit]) => {
      void args;
      return new Response(stream.body);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('새 생성을 시작하면 이전 요청을 취소하고, 취소된 요청은 에러를 표시하지 않는다', async () => {
    const first = controlledStream();
    const second = controlledStream();
    const bodies = [first.body, second.body];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = bodies.shift()!;
      init.signal?.addEventListener('abort', () => {
        void body.cancel().catch(() => {});
      });
      return new Response(body);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('첫번째', 'key', 'google');
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    act(() => {
      void result.current.generate('두번째', 'key', 'google');
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);

    second.push({ type: 'done', code: 'render(<b/>)' });
    second.close();

    await waitFor(() => expect(result.current.components).toHaveLength(1));
    expect(result.current.components[0].prompt).toBe('두번째');
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('개행 없이 끝난 마지막 done 이벤트도 처리한다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    // 줄바꿈 없이 스트림이 끝나는 경우 (프록시가 마지막 개행을 자르는 상황)
    stream.pushRaw(JSON.stringify({ type: 'done', code: 'render(<b/>)' }));
    stream.close();

    await waitFor(() => expect(result.current.components).toHaveLength(1));
    expect(result.current.components[0].code).toBe('render(<b/>)');
    expect(result.current.error).toBeNull();
  });

  it('줄 중간이나 한글 바이트 중간에서 청크가 쪼개져도 이어 붙인다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    const bytes = encoder.encode(`${JSON.stringify({ type: 'done', code: '// 안녕하세요\nrender(<b/>)' })}\n`);
    const cut = bytes.indexOf(0xec) + 1; // 한글 첫 글자 중간
    stream.pushBytes(bytes.slice(0, cut));
    stream.pushBytes(bytes.slice(cut));
    stream.close();

    await waitFor(() => expect(result.current.components).toHaveLength(1));
    expect(result.current.components[0].code).toBe('// 안녕하세요\nrender(<b/>)');
  });

  it('error 이벤트를 받으면 스트림 읽기를 취소한다', async () => {
    const onCancel = vi.fn();
    const stream = controlledStream(onCancel);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'error', error: '실패' });

    await waitFor(() => expect(result.current.error).toBe('실패'));
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
  });

  it('취소된 이전 요청이 뒤늦게 done을 받아도 컴포넌트를 추가하지 않는다', async () => {
    const first = controlledStream();
    const second = controlledStream();
    const bodies = [first.body, second.body];
    // abort가 이전 스트림을 끊어 주지 않는 상황: 이미 도착한 청크가 뒤늦게 처리될 수 있다.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(bodies.shift()!)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('첫번째', 'key', 'google');
    });
    act(() => {
      void result.current.generate('두번째', 'key', 'google');
    });

    first.push({ type: 'delta', text: 'stale ' });
    first.push({ type: 'done', code: 'render(<b>stale</b>)' });
    first.close();
    second.push({ type: 'done', code: 'render(<b>second</b>)' });
    second.close();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.components.map((c) => c.prompt)).toEqual(['두번째']);
    expect(result.current.streaming).toBeNull();
  });

  it('done 없이 스트림이 끝나면 에러로 처리한다', async () => {
    const stream = controlledStream();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream.body)));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', 'key', 'google');
    });
    stream.push({ type: 'delta', text: 'partial' });
    stream.close();

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.components).toHaveLength(0);
    expect(result.current.streaming).toBeNull();
  });
});
