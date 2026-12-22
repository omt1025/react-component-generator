import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

// react-live 대신 렌더 횟수를 세는 가짜 미리보기를 쓴다.
const livePreviewRender = vi.hoisted(() => vi.fn());
vi.mock('./components/LivePreview', () => ({
  LivePreview: ({ code }: { code: string }) => {
    livePreviewRender(code);
    return <div data-testid="live-preview">{code}</div>;
  },
}));

const encoder = new TextEncoder();

function mockStreamingFetch() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return Response.json({ envKeys: { anthropic: false, google: false } });
      }
      return new Response(body);
    }),
  );

  return {
    push: (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)),
    close: () => controller.close(),
  };
}

async function startGeneration() {
  localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved'));
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole('textbox', { name: '만들 컴포넌트 설명' }), '로그인 폼');
  await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));
}

describe('App 스트리밍 UX', () => {
  beforeEach(() => {
    localStorage.clear();
    livePreviewRender.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('스트리밍 중에는 미완성 코드로 미리보기를 렌더하지 않는다', async () => {
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'const Half = () => <di' });
    await screen.findByText(/const Half/);

    expect(screen.queryByTestId('live-preview')).not.toBeInTheDocument();
    expect(livePreviewRender).not.toHaveBeenCalled();

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();
  });

  it('델타가 도착해도 이미 만들어진 카드의 미리보기는 다시 렌더되지 않는다', async () => {
    localStorage.setItem(
      'rcg:components',
      JSON.stringify([
        { id: 'saved', prompt: '저장된 카드', code: 'render(<b>saved</b>)', createdAt: '2026-01-01T09:00:00.000Z' },
      ]),
    );
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'first ' });
    await screen.findByText(/first/);
    const rendersAfterFirstDelta = livePreviewRender.mock.calls.length;

    stream.push({ type: 'delta', text: 'second ' });
    await screen.findByText(/first second/);
    stream.push({ type: 'delta', text: 'third' });
    await screen.findByText(/first second third/);

    expect(livePreviewRender.mock.calls.length).toBe(rendersAfterFirstDelta);

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();
  });

  it('코드가 도착하면 코드 탭에 실시간으로 보여준다', async () => {
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'const Login = () => ' });
    expect(await screen.findByText(/const Login = \(\) =>/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '코드' })).toHaveAttribute('aria-selected', 'true');

    stream.push({ type: 'delta', text: '<form />;' });
    expect(await screen.findByText(/<form \/>;/)).toBeInTheDocument();

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();
  });

  it('생성이 끝나면 미리보기 탭으로 전환한다', async () => {
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'partial' });
    await screen.findByText(/partial/);

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: '미리보기' })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.getByRole('tab', { name: '미리보기' })).toBeEnabled();
    expect(screen.queryByText(/partial/)).not.toBeInTheDocument();
  });
});
