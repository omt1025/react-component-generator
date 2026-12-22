import { describe, it, expect } from 'vitest';
import { parseStreamEvents } from './streamEvents';

describe('parseStreamEvents', () => {
  it('완결된 줄을 이벤트로 파싱한다', () => {
    const { events, rest } = parseStreamEvents(
      '{"type":"delta","text":"a"}\n{"type":"done","code":"render(<b/>)"}\n',
    );
    expect(events).toEqual([
      { type: 'delta', text: 'a' },
      { type: 'done', code: 'render(<b/>)' },
    ]);
    expect(rest).toBe('');
  });

  it('줄바꿈이 오지 않은 꼬리는 rest로 남긴다', () => {
    const { events, rest } = parseStreamEvents('{"type":"delta","text":"a"}\n{"type":"del');
    expect(events).toEqual([{ type: 'delta', text: 'a' }]);
    expect(rest).toBe('{"type":"del');
  });

  it('error 이벤트를 파싱한다', () => {
    const { events } = parseStreamEvents('{"type":"error","error":"실패"}\n');
    expect(events).toEqual([{ type: 'error', error: '실패' }]);
  });

  it('JSON이 아닌 줄은 건너뛴다', () => {
    const { events } = parseStreamEvents('garbage\n{"type":"delta","text":"b"}\n');
    expect(events).toEqual([{ type: 'delta', text: 'b' }]);
  });

  it('알 수 없는 type이나 필드가 잘못된 이벤트는 건너뛴다', () => {
    const { events } = parseStreamEvents(
      '{"type":"unknown"}\n{"type":"delta","text":1}\n{"type":"done"}\n',
    );
    expect(events).toEqual([]);
  });

  it('빈 줄은 무시한다', () => {
    const { events } = parseStreamEvents('\n\n{"type":"delta","text":"c"}\n');
    expect(events).toEqual([{ type: 'delta', text: 'c' }]);
  });
});
