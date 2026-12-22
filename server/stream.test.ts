import { describe, it, expect } from 'vitest';
import {
  parseSseData,
  extractAnthropicDelta,
  extractGoogleDelta,
  encodeStreamEvent,
  detectAnthropicFailure,
  finalizeStream,
} from './stream';

describe('parseSseData', () => {
  it('완결된 이벤트의 data 페이로드를 추출한다', () => {
    const { payloads, rest } = parseSseData('data: {"a":1}\n\ndata: {"a":2}\n\n');
    expect(payloads).toEqual(['{"a":1}', '{"a":2}']);
    expect(rest).toBe('');
  });

  it('끝나지 않은 이벤트는 rest로 남긴다', () => {
    const { payloads, rest } = parseSseData('data: {"a":1}\n\ndata: {"a"');
    expect(payloads).toEqual(['{"a":1}']);
    expect(rest).toBe('data: {"a"');
  });

  it('event: 줄은 무시하고 data만 추출한다', () => {
    const { payloads } = parseSseData('event: content_block_delta\ndata: {"x":1}\n\n');
    expect(payloads).toEqual(['{"x":1}']);
  });

  it('CRLF 줄바꿈도 처리한다', () => {
    const { payloads } = parseSseData('data: {"a":1}\r\n\r\n');
    expect(payloads).toEqual(['{"a":1}']);
  });
});

describe('extractAnthropicDelta', () => {
  it('text_delta 이벤트에서 텍스트를 꺼낸다', () => {
    const data = JSON.stringify({
      type: 'content_block_delta',
      delta: { type: 'text_delta', text: 'const A' },
    });
    expect(extractAnthropicDelta(data)).toBe('const A');
  });

  it('텍스트가 없는 이벤트는 null을 반환한다', () => {
    expect(extractAnthropicDelta(JSON.stringify({ type: 'message_start' }))).toBeNull();
  });

  it('JSON이 아닌 데이터는 null을 반환한다', () => {
    expect(extractAnthropicDelta('not json')).toBeNull();
  });
});

describe('extractGoogleDelta', () => {
  it('candidates의 parts 텍스트를 이어 붙여 반환한다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'ab' }, { text: 'cd' }] } }],
    });
    expect(extractGoogleDelta(data)).toEqual({ text: 'abcd', failure: null });
  });

  it('finishReason이 STOP이면 실패가 아니다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'STOP' }],
    });
    expect(extractGoogleDelta(data)).toEqual({ text: 'x', failure: null });
  });

  it('finishReason이 MAX_TOKENS면 잘림 실패로 표시한다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }],
    });
    expect(extractGoogleDelta(data).failure).toContain('너무 길어');
  });

  it('SAFETY 같은 비정상 finishReason은 실패로 표시한다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }],
    });
    expect(extractGoogleDelta(data).failure).not.toBeNull();
  });

  it('error 페이로드는 실패로 표시한다', () => {
    const data = JSON.stringify({ error: { code: 500, message: 'boom' } });
    expect(extractGoogleDelta(data).failure).not.toBeNull();
  });

  it('프롬프트가 차단되면(promptFeedback.blockReason) 실패로 표시한다', () => {
    const data = JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } });
    expect(extractGoogleDelta(data).failure).not.toBeNull();
  });

  it('JSON이 아닌 데이터는 빈 텍스트를 반환한다', () => {
    expect(extractGoogleDelta('nope')).toEqual({ text: '', failure: null });
  });
});

describe('detectAnthropicFailure', () => {
  it('stop_reason이 max_tokens면 잘림 실패를 반환한다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'max_tokens' } });
    expect(detectAnthropicFailure(data)).toContain('너무 길어');
  });

  it('stop_reason이 end_turn이면 null을 반환한다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    expect(detectAnthropicFailure(data)).toBeNull();
  });

  it('stop_reason이 stop_sequence면 null을 반환한다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'stop_sequence' } });
    expect(detectAnthropicFailure(data)).toBeNull();
  });

  it('stop_reason이 refusal이면 실패를 반환한다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'refusal' } });
    expect(detectAnthropicFailure(data)).not.toBeNull();
  });

  it('stop_reason이 pause_turn이면 실패를 반환한다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'pause_turn' } });
    expect(detectAnthropicFailure(data)).not.toBeNull();
  });

  it('stop_reason이 아직 null인 message_delta는 실패가 아니다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: null } });
    expect(detectAnthropicFailure(data)).toBeNull();
  });

  it('스트림 중간 error 이벤트는 실패로 반환한다', () => {
    const data = JSON.stringify({ type: 'error', error: { type: 'overloaded_error' } });
    expect(detectAnthropicFailure(data)).not.toBeNull();
  });

  it('텍스트 delta 이벤트는 null을 반환한다', () => {
    const data = JSON.stringify({
      type: 'content_block_delta',
      delta: { type: 'text_delta', text: 'a' },
    });
    expect(detectAnthropicFailure(data)).toBeNull();
  });
});

describe('finalizeStream', () => {
  it('실패 사유가 있으면 error 이벤트를 반환한다', () => {
    expect(finalizeStream('const A = 1', '잘렸습니다')).toEqual({
      type: 'error',
      error: '잘렸습니다',
    });
  });

  it('텍스트가 비어 있으면 error 이벤트를 반환한다', () => {
    expect(finalizeStream('  \n ', null).type).toBe('error');
  });

  it('정상 텍스트는 코드펜스를 제거하고 render 호출을 보장한 done 이벤트를 반환한다', () => {
    const event = finalizeStream('```jsx\nconst Card = () => <b/>;\n```', null);
    expect(event).toEqual({
      type: 'done',
      code: 'const Card = () => <b/>;\n\nrender(<Card />);',
    });
  });
});

describe('encodeStreamEvent', () => {
  it('이벤트를 JSON 한 줄(NDJSON)로 직렬화한다', () => {
    expect(encodeStreamEvent({ type: 'delta', text: 'a\nb' })).toBe(
      '{"type":"delta","text":"a\\nb"}\n',
    );
  });
});
