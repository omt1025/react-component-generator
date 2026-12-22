import type { StreamEvent } from '../types';

function toStreamEvent(raw: unknown): StreamEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const event = raw as Record<string, unknown>;

  if (event.type === 'delta' && typeof event.text === 'string') {
    return { type: 'delta', text: event.text };
  }
  if (event.type === 'done' && typeof event.code === 'string') {
    return { type: 'done', code: event.code };
  }
  if (event.type === 'error' && typeof event.error === 'string') {
    return { type: 'error', error: event.error };
  }
  return null;
}

/**
 * NDJSON 버퍼에서 완결된 줄을 이벤트로 파싱한다.
 * 줄바꿈으로 끝나지 않은 꼬리는 rest로 돌려줘서 다음 청크와 이어 붙이게 한다.
 * 깨진 줄이나 모르는 이벤트는 렌더링을 깨뜨리지 않도록 건너뛴다.
 */
export function parseStreamEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';

  const events: StreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const event = toStreamEvent(JSON.parse(line));
      if (event) events.push(event);
    } catch {
      // 깨진 줄은 무시한다.
    }
  }

  return { events, rest };
}
