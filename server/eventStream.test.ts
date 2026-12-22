import { describe, it, expect, vi } from 'vitest';
import { toEventStream, type StreamEvent } from './stream';

const encoder = new TextEncoder();

/** 청크 배열을 하나씩 내보내는 가짜 업스트림. pull 횟수를 셀 수 있다. */
function fakeUpstream(chunks: Array<string | Uint8Array>, hooks: { onPull?: () => void; onCancel?: () => void } = {}) {
  let index = 0;
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        hooks.onPull?.();
        if (index >= chunks.length) {
          controller.close();
          return;
        }
        const chunk = chunks[index++];
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      },
      cancel() {
        hooks.onCancel?.();
      },
    },
    { highWaterMark: 0 },
  );
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<StreamEvent[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as StreamEvent);
}

const anthropicDelta = (text: string) =>
  `data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text } })}\n\n`;
const googleChunk = (text: string, finishReason?: string) =>
  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, ...(finishReason && { finishReason }) }] })}\n\n`;

describe('toEventStream', () => {
  it('delta 이벤트를 흘려보내고 마지막에 done을 보낸다', async () => {
    const events = await collect(
      toEventStream(fakeUpstream([googleChunk('const A = () => <b/>;', 'STOP')]), 'google'),
    );
    expect(events).toEqual([
      { type: 'delta', text: 'const A = () => <b/>;' },
      { type: 'done', code: 'const A = () => <b/>;' },
    ]);
  });

  it('이벤트 JSON이 청크 중간에서 쪼개져도 이어 붙여 처리한다', async () => {
    const full = anthropicDelta('const X = 1;');
    const events = await collect(
      toEventStream(fakeUpstream([full.slice(0, 25), full.slice(25)]), 'anthropic'),
    );
    expect(events[0]).toEqual({ type: 'delta', text: 'const X = 1;' });
  });

  it('멀티바이트 문자가 청크 경계에서 쪼개져도 깨지지 않는다', async () => {
    const bytes = encoder.encode(anthropicDelta('안녕하세요'));
    const cut = bytes.indexOf(0xec) + 1; // 한글 첫 글자 중간
    const events = await collect(
      toEventStream(fakeUpstream([bytes.slice(0, cut), bytes.slice(cut)]), 'anthropic'),
    );
    expect(events[0]).toEqual({ type: 'delta', text: '안녕하세요' });
  });

  it('CRLF가 \\r과 \\n 사이에서 쪼개져도 처리한다', async () => {
    const crlf = anthropicDelta('const Y = 2;').replace(/\n/g, '\r\n');
    const cut = crlf.indexOf('\r\n\r\n') + 1; // 첫 \r 직후
    const events = await collect(
      toEventStream(fakeUpstream([crlf.slice(0, cut), crlf.slice(cut)]), 'anthropic'),
    );
    expect(events[0]).toEqual({ type: 'delta', text: 'const Y = 2;' });
  });

  it('끝에 빈 줄이 없는 마지막 이벤트도 flush한다', async () => {
    const last = googleChunk('const Z = 3;').trimEnd();
    const events = await collect(toEventStream(fakeUpstream([last]), 'google'));
    expect(events[0]).toEqual({ type: 'delta', text: 'const Z = 3;' });
    expect(events[events.length - 1].type).toBe('done');
  });

  it('Google MAX_TOKENS는 done 없이 error로 끝난다', async () => {
    const events = await collect(
      toEventStream(fakeUpstream([googleChunk('const A', 'MAX_TOKENS')]), 'google'),
    );
    expect(events[events.length - 1].type).toBe('error');
    expect(events.some((e) => e.type === 'done')).toBe(false);
  });

  it('Anthropic refusal은 error로 끝난다', async () => {
    const refusal = `data: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'refusal' } })}\n\n`;
    const events = await collect(toEventStream(fakeUpstream([anthropicDelta('죄송합니다'), refusal]), 'anthropic'));
    expect(events[events.length - 1].type).toBe('error');
  });

  it('텍스트가 없으면 error로 끝난다', async () => {
    const events = await collect(toEventStream(fakeUpstream([]), 'anthropic'));
    expect(events).toEqual([{ type: 'error', error: expect.any(String) }]);
  });

  it('업스트림 읽기가 실패하면 고정 문구의 error 이벤트를 보낸다', async () => {
    const failing = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error('connect failed https://example.com/?key=SECRET-KEY');
      },
    });
    const events = await collect(toEventStream(failing, 'google'));
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('error');
    expect(JSON.stringify(events)).not.toContain('SECRET-KEY');
  });

  it('이벤트 하나가 상한보다 길어지면 error로 끝내고 업스트림을 취소한다', async () => {
    const onCancel = vi.fn();
    const endless = 'data: ' + 'a'.repeat(200); // 빈 줄이 없는 이벤트
    const events = await collect(
      toEventStream(fakeUpstream([endless, endless], { onCancel }), 'anthropic', { maxBufferLength: 100 }),
    );
    expect(events[events.length - 1].type).toBe('error');
    expect(onCancel).toHaveBeenCalled();
  });

  it('클라이언트가 취소하면 업스트림도 취소하고 onClose를 호출한다', async () => {
    const onCancel = vi.fn();
    const onClose = vi.fn();
    const stream = toEventStream(
      fakeUpstream([anthropicDelta('a'), anthropicDelta('b'), anthropicDelta('c')], { onCancel }),
      'anthropic',
      { onClose },
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    expect(onCancel).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('정상 종료되면 onClose를 한 번 호출한다', async () => {
    const onClose = vi.fn();
    await collect(toEventStream(fakeUpstream([googleChunk('const A = 1;')]), 'google', { onClose }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('소비자가 읽는 만큼만 업스트림을 읽는다 (backpressure)', async () => {
    const onPull = vi.fn();
    const chunks = Array.from({ length: 6 }, (_, i) => anthropicDelta(`part${i} `));
    const stream = toEventStream(fakeUpstream(chunks, { onPull }), 'anthropic');
    const reader = stream.getReader();
    await reader.read();
    expect(onPull.mock.calls.length).toBeLessThan(chunks.length);
    await reader.cancel();
  });
});
