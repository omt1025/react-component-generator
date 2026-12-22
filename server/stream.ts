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
