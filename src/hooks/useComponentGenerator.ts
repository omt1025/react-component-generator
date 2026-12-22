import { useState, useCallback, useEffect, useRef } from 'react';
import { usePersistentState } from './usePersistentState';
import { parseComponents } from '../utils/parseComponents';
import { parseStreamEvents } from '../utils/streamEvents';
import type { GeneratedComponent, Provider } from '../types';

interface StreamingState {
  prompt: string;
  code: string;
}

interface UseComponentGeneratorReturn {
  components: GeneratedComponent[];
  /** 생성 중인 컴포넌트의 프롬프트와 지금까지 도착한 코드. 생성 중이 아니면 null. */
  streaming: StreamingState | null;
  isLoading: boolean;
  error: string | null;
  generate: (prompt: string, apiKey: string | undefined, provider: Provider) => Promise<void>;
  removeComponent: (id: string) => void;
  clearAll: () => void;
}

export function useComponentGenerator(): UseComponentGeneratorReturn {
  const [components, setComponents] = usePersistentState<GeneratedComponent[]>(
    'rcg:components',
    [],
    parseComponents,
  );
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 화면을 떠나면 진행 중인 요청을 취소해 서버가 업스트림을 끝까지 소비하지 않게 한다.
  useEffect(() => () => abortRef.current?.abort(), []);

  const generate = useCallback(async (prompt: string, apiKey: string | undefined, provider: Provider) => {
    // 이전 요청이 남아 있으면 취소하고, 이 요청만 상태를 갱신하게 한다.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setStreaming({ prompt, code: '' });

    try {
      const res = await fetch('/api/generate/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...(apiKey && { apiKey }), provider }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate component');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let code = '';
      let finalCode: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parsed = parseStreamEvents(buffer);
        buffer = parsed.rest;

        for (const event of parsed.events) {
          if (event.type === 'delta') {
            code += event.text;
            setStreaming({ prompt, code });
          } else if (event.type === 'done') {
            finalCode = event.code;
          } else {
            throw new Error(event.error);
          }
        }
      }

      if (finalCode === null) {
        throw new Error('응답이 완료되기 전에 연결이 끊어졌습니다. 다시 시도해주세요.');
      }
      if (!finalCode.trim()) {
        throw new Error('모델이 빈 응답을 반환했습니다. 다시 시도해주세요.');
      }

      const newComponent: GeneratedComponent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt,
        code: finalCode,
        createdAt: new Date(),
      };

      setComponents((prev) => [newComponent, ...prev]);
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(null);
        setIsLoading(false);
      }
    }
  }, [setComponents]);

  const removeComponent = useCallback((id: string) => {
    setComponents((prev) => prev.filter((c) => c.id !== id));
  }, [setComponents]);

  const clearAll = useCallback(() => {
    setComponents([]);
  }, [setComponents]);

  return { components, streaming, isLoading, error, generate, removeComponent, clearAll };
}
