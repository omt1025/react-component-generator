export type Provider = 'anthropic' | 'google';

// /api/generate/stream이 NDJSON 한 줄씩 내려보내는 이벤트. server/stream.ts의 StreamEvent와 같은 형태다.
export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

export interface GeneratedComponent {
  id: string;
  prompt: string;
  code: string;
  createdAt: Date;
}
