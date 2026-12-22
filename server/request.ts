// 요청 검증, 에러 응답 정제, 동시 요청 제한 등 부수효과 없는 서버 로직.
// index.ts는 import 시점에 Bun.serve를 실행하므로 테스트가 필요한 로직은 여기에 둔다.

export type Provider = 'anthropic' | 'google';

const PROVIDERS: readonly Provider[] = ['anthropic', 'google'];

export const MAX_PROMPT_LENGTH = 8000;
export const MAX_API_KEY_LENGTH = 512;

export interface GenerateRequest {
  prompt: string;
  apiKey?: string;
  provider: Provider;
}

/**
 * 요청 본문의 모양과 타입을 검증한다. 키/prompt 필수 여부는 호출 쪽이
 * 기존 순서(키 확인 후 prompt 확인)대로 판단하므로, prompt가 없으면 빈 문자열로 통과시킨다.
 */
export function parseGenerateRequest(
  raw: unknown,
): { ok: true; value: GenerateRequest } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: '요청 본문이 올바르지 않습니다.' };
  }
  const body = raw as Record<string, unknown>;

  const provider = body.provider ?? 'anthropic';
  if (typeof provider !== 'string' || !PROVIDERS.includes(provider as Provider)) {
    return { ok: false, error: '지원하지 않는 provider입니다.' };
  }

  if (
    body.apiKey !== undefined &&
    (typeof body.apiKey !== 'string' || body.apiKey.length > MAX_API_KEY_LENGTH)
  ) {
    return { ok: false, error: '요청 본문이 올바르지 않습니다.' };
  }

  const prompt = body.prompt ?? '';
  if (typeof prompt !== 'string') {
    return { ok: false, error: '요청 본문이 올바르지 않습니다.' };
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return { ok: false, error: `프롬프트는 ${MAX_PROMPT_LENGTH}자 이하여야 합니다.` };
  }

  return {
    ok: true,
    value: { prompt, apiKey: body.apiKey as string | undefined, provider: provider as Provider },
  };
}

const TRUNCATED_HINT = '너무 길어';
const NO_MODEL_MESSAGE = '시도할 모델이 없습니다.';
const GENERIC_ERROR = '요청 처리 중 오류가 발생했습니다.';

/**
 * 던져진 에러 메시지를 클라이언트에 보낼 응답으로 바꾼다.
 * `... API error: <status>` 형식은 상태 코드로 분류하고, 우리가 만든 사용자용 문구만 그대로 통과시킨다.
 * 그 밖의 메시지(fetch 예외 등)는 요청 URL이나 키가 섞일 수 있어 일반 문구로 치환한다.
 */
export function toErrorResponse(message: string): { status: number; error: string } {
  const match = message.match(/API error: (\d{3})/);
  if (match) {
    if (match[1] === '503') {
      return { status: 503, error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.' };
    }
    if (match[1] === '429') {
      return { status: 429, error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' };
    }
    return { status: 500, error: message };
  }

  if (message.includes(TRUNCATED_HINT) || message === NO_MODEL_MESSAGE) {
    return { status: 500, error: message };
  }

  return { status: 500, error: GENERIC_ERROR };
}

/** 동시에 진행할 수 있는 요청 수를 제한한다. release는 여러 번 불러도 한 번만 반환한다. */
export function createLimiter(max: number): { tryAcquire: () => (() => void) | null } {
  let active = 0;
  return {
    tryAcquire() {
      if (active >= max) return null;
      active += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active -= 1;
      };
    },
  };
}

/** /api/config 응답. 키 값은 절대 담지 않고 보유 여부(boolean)만 반환한다. */
export function toConfigPayload(keys: Record<Provider, string | undefined>): {
  envKeys: Record<Provider, boolean>;
} {
  return { envKeys: { anthropic: !!keys.anthropic, google: !!keys.google } };
}
