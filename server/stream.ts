// 스트리밍 응답 처리용 순수 함수들. 부수효과가 없어 단위 테스트가 가능하다.
import { stripCodeFences, ensureRenderCall } from './generator';

export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

/**
 * SSE 버퍼에서 완결된 이벤트(빈 줄로 끝나는 블록)의 data 페이로드를 추출한다.
 * 아직 끝나지 않은 꼬리는 rest로 돌려줘서 다음 청크와 이어 붙이게 한다.
 */
export function parseSseData(buffer: string): { payloads: string[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';

  const payloads = blocks.flatMap((block) =>
    block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trim()),
  );

  return { payloads, rest };
}

function safeParse(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/** Anthropic SSE 이벤트 하나에서 증분 텍스트를 꺼낸다. 텍스트가 없으면 null. */
export function extractAnthropicDelta(data: string): string | null {
  const event = safeParse(data) as {
    type?: string;
    delta?: { type?: string; text?: string };
  } | null;

  if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
    return event.delta.text ?? null;
  }
  return null;
}

const TRUNCATED_MESSAGE = '생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.';
const UPSTREAM_ERROR_MESSAGE = '모델 응답 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';

/**
 * Google SSE 이벤트 하나에서 증분 텍스트와 실패 사유를 꺼낸다.
 * MAX_TOKENS 잘림, STOP 이외의 비정상 종료(SAFETY 등), 중간 error 페이로드,
 * 프롬프트 차단(promptFeedback)을 모두 실패로 본다.
 */
export function extractGoogleDelta(data: string): { text: string; failure: string | null } {
  const event = safeParse(data) as {
    error?: unknown;
    promptFeedback?: { blockReason?: string };
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  } | null;

  const candidate = event?.candidates?.[0];
  const finishReason = candidate?.finishReason;

  let failure: string | null = null;
  if (finishReason === 'MAX_TOKENS') failure = TRUNCATED_MESSAGE;
  else if (event?.error || event?.promptFeedback?.blockReason) failure = UPSTREAM_ERROR_MESSAGE;
  else if (finishReason && finishReason !== 'STOP') failure = UPSTREAM_ERROR_MESSAGE;

  return {
    text: candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '',
    failure,
  };
}

/** 클라이언트로 보내는 스트림 이벤트를 NDJSON 한 줄로 직렬화한다. */
export function encodeStreamEvent(event: StreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

/** Anthropic SSE 이벤트 하나에서 실패 사유(max_tokens 잘림, 중간 error 이벤트)를 꺼낸다. */
export function detectAnthropicFailure(data: string): string | null {
  const event = safeParse(data) as {
    type?: string;
    delta?: { stop_reason?: string };
  } | null;

  if (event?.type === 'error') return UPSTREAM_ERROR_MESSAGE;

  const stopReason = event?.type === 'message_delta' ? event.delta?.stop_reason : null;
  if (stopReason === 'max_tokens') return TRUNCATED_MESSAGE;
  // end_turn, stop_sequence 외의 종료(refusal, pause_turn 등)는 코드가 온전하지 않다고 본다.
  if (stopReason && stopReason !== 'end_turn' && stopReason !== 'stop_sequence') {
    return UPSTREAM_ERROR_MESSAGE;
  }
  return null;
}

/**
 * 스트림이 끝났을 때 클라이언트에 보낼 마지막 이벤트를 결정한다.
 * 실패 사유가 있거나 텍스트가 비어 있으면 error, 아니면 정규화한 코드를 담은 done.
 */
export function finalizeStream(fullText: string, failure: string | null): StreamEvent {
  if (failure) return { type: 'error', error: failure };
  if (!fullText.trim()) {
    return { type: 'error', error: '모델이 빈 응답을 반환했습니다. 다시 시도해주세요.' };
  }
  return { type: 'done', code: ensureRenderCall(stripCodeFences(fullText)) };
}

const DEFAULT_MAX_BUFFER_LENGTH = 1_000_000;
const STREAM_ERROR_MESSAGE = '스트림 처리 중 오류가 발생했습니다.';
const BUFFER_OVERFLOW_MESSAGE = '모델 응답 형식이 올바르지 않습니다. 다시 시도해주세요.';

/**
 * 업스트림 SSE 본문을 클라이언트용 NDJSON 이벤트(delta/done/error) 스트림으로 변환한다.
 *
 * - pull 방식이라 소비자가 읽는 만큼만 업스트림을 읽는다 (backpressure).
 * - 에러 문구는 고정 문자열이다. 요청 URL이나 에러 객체를 담지 않는다 (Google 키가 URL에 있다).
 * - onClose는 정상 종료, 에러, 취소 중 어느 경우든 정확히 한 번 호출된다.
 */
export function toEventStream(
  upstream: ReadableStream<Uint8Array>,
  provider: 'anthropic' | 'google',
  options: { onClose?: () => void; maxBufferLength?: number } = {},
): ReadableStream<Uint8Array> {
  const { onClose, maxBufferLength = DEFAULT_MAX_BUFFER_LENGTH } = options;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.getReader();

  let buffer = '';
  let fullText = '';
  let failure: string | null = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    onClose?.();
  };

  // SSE 페이로드를 처리해 delta 이벤트로 바꾼다. 실패 사유는 failure에 모아 둔다.
  const toDeltas = (payloads: string[]): StreamEvent[] => {
    const events: StreamEvent[] = [];
    for (const payload of payloads) {
      let text: string | null;
      if (provider === 'google') {
        const delta = extractGoogleDelta(payload);
        failure ??= delta.failure;
        text = delta.text;
      } else {
        failure ??= detectAnthropicFailure(payload);
        text = extractAnthropicDelta(payload);
      }
      if (text) {
        fullText += text;
        events.push({ type: 'delta', text });
      }
    }
    return events;
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const send = (events: StreamEvent[]) => {
        for (const event of events) controller.enqueue(encoder.encode(encodeStreamEvent(event)));
      };

      try {
        // 큐에 아무것도 넣지 못한 채 반환하면 대기 중인 read()가 멈추므로, 이벤트가 생길 때까지 계속 읽는다.
        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            const tail = toDeltas(parseSseData(`${buffer}\n\n`).payloads);
            send([...tail, finalizeStream(fullText, failure)]);
            controller.close();
            close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseData(buffer);
          buffer = parsed.rest;

          if (buffer.length > maxBufferLength) {
            await reader.cancel().catch(() => {});
            send([{ type: 'error', error: BUFFER_OVERFLOW_MESSAGE }]);
            controller.close();
            close();
            return;
          }

          const events = toDeltas(parsed.payloads);
          if (events.length > 0) {
            send(events);
            return;
          }
        }
      } catch {
        await reader.cancel().catch(() => {});
        try {
          send([{ type: 'error', error: STREAM_ERROR_MESSAGE }]);
          controller.close();
        } catch {
          // 이미 닫히거나 취소된 스트림이면 무시한다.
        }
        close();
      }
    },
    cancel(reason) {
      close();
      return reader.cancel(reason);
    },
  });
}
