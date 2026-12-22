import type { GeneratedComponent } from '../types';

export function parseComponents(raw: unknown): GeneratedComponent[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  return raw.flatMap((item): GeneratedComponent[] => {
    const { id, prompt, code, createdAt } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || typeof prompt !== 'string' || typeof code !== 'string') return [];
    const date = new Date(createdAt as string);
    if (Number.isNaN(date.getTime())) return [];
    return [{ id, prompt, code, createdAt: date }];
  });
}
