import { describe, it, expect } from 'vitest';
import {
  parseGenerateRequest,
  toErrorResponse,
  createLimiter,
  toConfigPayload,
  MAX_PROMPT_LENGTH,
  MAX_API_KEY_LENGTH,
} from './request';

describe('parseGenerateRequest', () => {
  it('정상 요청을 파싱한다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', apiKey: 'k', provider: 'google' });
    expect(result).toEqual({ ok: true, value: { prompt: '버튼', apiKey: 'k', provider: 'google' } });
  });

  it('provider가 없으면 anthropic을 기본값으로 쓴다', () => {
    const result = parseGenerateRequest({ prompt: '버튼' });
    expect(result).toMatchObject({ ok: true, value: { provider: 'anthropic' } });
  });

  it('허용하지 않는 provider는 거부한다', () => {
    expect(parseGenerateRequest({ prompt: 'x', provider: 'openai' }).ok).toBe(false);
  });

  it('객체가 아닌 본문은 거부한다', () => {
    expect(parseGenerateRequest(null).ok).toBe(false);
    expect(parseGenerateRequest('text').ok).toBe(false);
  });

  it('문자열이 아닌 prompt는 거부한다', () => {
    expect(parseGenerateRequest({ prompt: { a: 1 } }).ok).toBe(false);
    expect(parseGenerateRequest({ prompt: 123 }).ok).toBe(false);
  });

  it('prompt가 최대 길이를 넘으면 거부한다', () => {
    const tooLong = 'a'.repeat(MAX_PROMPT_LENGTH + 1);
    expect(parseGenerateRequest({ prompt: tooLong }).ok).toBe(false);
  });

  it('prompt가 없으면 빈 문자열로 통과시킨다 (필수 검사는 호출 쪽 순서에 맡긴다)', () => {
    expect(parseGenerateRequest({})).toMatchObject({ ok: true, value: { prompt: '' } });
  });

  it('apiKey가 최대 길이를 넘으면 거부한다', () => {
    expect(parseGenerateRequest({ prompt: 'x', apiKey: 'k'.repeat(MAX_API_KEY_LENGTH + 1) }).ok).toBe(false);
  });

  it('최대 길이의 apiKey는 허용한다', () => {
    expect(parseGenerateRequest({ prompt: 'x', apiKey: 'k'.repeat(MAX_API_KEY_LENGTH) }).ok).toBe(true);
  });

  it('문자열이 아닌 apiKey는 거부한다', () => {
    expect(parseGenerateRequest({ prompt: 'x', apiKey: 123 }).ok).toBe(false);
  });
});

describe('toErrorResponse', () => {
  it('503 상태 코드를 과부하 문구로 변환한다', () => {
    expect(toErrorResponse('Gemini API error: 503')).toMatchObject({ status: 503 });
  });

  it('429 상태 코드를 요청 과다 문구로 변환한다', () => {
    expect(toErrorResponse('Claude API error: 429')).toMatchObject({ status: 429 });
  });

  it('그 밖의 API 상태 에러는 상태 코드만 담은 메시지를 500으로 돌려준다', () => {
    expect(toErrorResponse('Claude API error: 401')).toEqual({
      status: 500,
      error: 'Claude API error: 401',
    });
  });

  it('메시지에 우연히 503이 들어 있어도 API 에러가 아니면 503으로 분류하지 않는다', () => {
    expect(toErrorResponse('Unexpected token 503 in JSON').status).toBe(500);
  });

  it('알려진 사용자용 메시지(잘림)는 그대로 전달한다', () => {
    const message = '생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.';
    expect(toErrorResponse(message)).toEqual({ status: 500, error: message });
  });

  it('URL이나 키가 섞인 알 수 없는 에러는 일반 문구로 바꾼다', () => {
    const { error } = toErrorResponse(
      'fetch failed: https://generativelanguage.googleapis.com/v1beta/models/x?key=SECRET-KEY',
    );
    expect(error).not.toContain('SECRET-KEY');
    expect(error).not.toContain('https://');
  });
});

describe('createLimiter', () => {
  it('최대 개수까지만 획득할 수 있다', () => {
    const limiter = createLimiter(2);
    expect(limiter.tryAcquire()).not.toBeNull();
    expect(limiter.tryAcquire()).not.toBeNull();
    expect(limiter.tryAcquire()).toBeNull();
  });

  it('반환하면 다시 획득할 수 있다', () => {
    const limiter = createLimiter(1);
    const release = limiter.tryAcquire()!;
    release();
    expect(limiter.tryAcquire()).not.toBeNull();
  });

  it('같은 release를 여러 번 호출해도 한 번만 반환한다', () => {
    const limiter = createLimiter(1);
    const release = limiter.tryAcquire()!;
    release();
    release();
    expect(limiter.tryAcquire()).not.toBeNull();
    expect(limiter.tryAcquire()).toBeNull();
  });
});

describe('toConfigPayload', () => {
  it('키 보유 여부만 boolean으로 반환하고 키 값은 포함하지 않는다', () => {
    const payload = toConfigPayload({ anthropic: 'sk-ant-SECRET', google: undefined });
    expect(payload).toEqual({ envKeys: { anthropic: true, google: false } });
    expect(JSON.stringify(payload)).not.toContain('SECRET');
  });
});
