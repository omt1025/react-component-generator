export function readStorage<T>(
  key: string,
  fallback: T,
  parse: (raw: unknown) => T | undefined = (raw) => raw as T,
): T {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  try {
    const parsed = parse(JSON.parse(stored));
    return parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간이 가득 찼거나 접근이 차단된 경우: 저장만 포기하고 앱은 계속 동작한다.
  }
}
