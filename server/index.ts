import { stripCodeFences, ensureRenderCall } from './generator';
import { withModelFallback } from './fallback';
import { toEventStream } from './stream';
import {
  parseGenerateRequest,
  toErrorResponse,
  createLimiter,
  toConfigPayload,
  type Provider,
} from './request';

// 우선순위 순서. 앞 모델이 실패하면 다음 모델로 폴백한다.
const GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];

const SYSTEM_PROMPT = `You are a React component generator. Generate a single React component based on the user's description.

Rules:
- Use inline styles only (no CSS imports, no CSS modules)
- Do NOT use import statements — React is already available in scope as a global
- Define the component as a function, then call render(<ComponentName />) at the end
- Make the component visually appealing with proper styling
- Use React hooks if needed (e.g., React.useState, React.useEffect)
- The component must be completely self-contained
- Respond with ONLY the code block — no explanations, no markdown fences
- Use descriptive variable names and clean formatting
- For colors, prefer modern palettes (gradients, shadows, etc.)
- Ensure the component is interactive where appropriate (hover states, click handlers, etc.)
- Do NOT use TypeScript syntax — no type annotations, no interfaces, no generics, no "as" casts. Write plain JavaScript only.

Example output format:
const GradientButton = () => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <button
      style={{
        background: hovered
          ? 'linear-gradient(135deg, #667eea, #764ba2)'
          : 'linear-gradient(135deg, #764ba2, #667eea)',
        color: 'white',
        border: 'none',
        padding: '12px 24px',
        borderRadius: '8px',
        fontSize: '16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        transform: hovered ? 'scale(1.05)' : 'scale(1)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      Click me
    </button>
  );
};

render(<GradientButton />);`;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const ENV_KEYS: Record<Provider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  google: process.env.GOOGLE_API_KEY,
};

function resolveApiKey(provider: Provider, clientKey?: string): string | null {
  return clientKey || ENV_KEYS[provider] || null;
}

async function callAnthropic(prompt: string, apiKey: string): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text?: string }>;
  };

  return data.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

async function callGoogleModel(prompt: string, apiKey: string, model: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates: Array<{
      content: { parts: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }

  return (
    candidate?.content?.parts
      ?.map((part) => part.text)
      ?.join('') ?? ''
  );
}

async function callGoogle(prompt: string, apiKey: string): Promise<string> {
  return withModelFallback(GOOGLE_MODELS, (model) => callGoogleModel(prompt, apiKey, model));
}


// 스트리밍 경로는 업스트림 연결을 먼저 연 뒤(여기서 상태 코드 에러를 던진다) 본문을 흘려보낸다.
// signal은 요청(req.signal)에 연결돼 있어, 클라이언트가 끊으면 업스트림 호출도 함께 취소된다.
async function openAnthropicStream(prompt: string, apiKey: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    signal,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Claude API error: ${response.status}`);
  }
  return response;
}

async function openGoogleStream(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const response = await fetch(url, {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok || !response.body) {
    // 폴백으로 다음 모델을 시도하기 전에 실패한 응답 본문을 정리한다.
    await response.body?.cancel().catch(() => {});
    throw new Error(`Gemini API error: ${response.status}`);
  }
  return response;
}

function openUpstream(
  provider: Provider,
  prompt: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<Response> {
  return provider === 'google'
    ? withModelFallback(GOOGLE_MODELS, (model) => openGoogleStream(prompt, apiKey, model, signal))
    : openAnthropicStream(prompt, apiKey, signal);
}

// 동시에 진행하는 스트림 수 상한. 서버 키로 호출이 몰리는 것을 막는다.
const MAX_CONCURRENT_STREAMS = 10;
const streamLimiter = createLimiter(MAX_CONCURRENT_STREAMS);

// prompt 8000자(한글 포함)와 키 길이 상한을 넉넉히 덮는 크기. 그 이상의 본문은 읽기 전에 거절한다.
const MAX_REQUEST_BODY_BYTES = 64 * 1024;

const server = Bun.serve({
  port: 3002,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  async fetch(req) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return Response.json(toConfigPayload(ENV_KEYS), { headers: CORS_HEADERS });
    }

    const isStream = url.pathname === '/api/generate/stream';

    if (req.method === 'POST' && (url.pathname === '/api/generate' || isStream)) {
      let releaseSlot: (() => void) | null = null;
      try {
        let body: unknown;
        try {
          body = await req.json();
        } catch {
          return Response.json(
            { error: '요청 본문이 올바른 JSON이 아닙니다.' },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        const parsed = parseGenerateRequest(body);
        if (!parsed.ok) {
          return Response.json({ error: parsed.error }, { status: 400, headers: CORS_HEADERS });
        }
        const { prompt, apiKey, provider } = parsed.value;

        const resolvedKey = resolveApiKey(provider, apiKey);

        if (!resolvedKey) {
          return Response.json(
            { error: `API key is required. Set ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GOOGLE_API_KEY'} in .env or enter it manually.` },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        if (!prompt) {
          return Response.json(
            { error: 'Prompt is required' },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        if (isStream) {
          releaseSlot = streamLimiter.tryAcquire();
          if (!releaseSlot) {
            return Response.json(
              { error: '동시에 생성 중인 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
              { status: 429, headers: CORS_HEADERS }
            );
          }

          // 업스트림 연결 실패는 아래 catch가 일반 JSON 에러로 매핑한다.
          const upstream = await openUpstream(provider, prompt, resolvedKey, req.signal);
          const slot = releaseSlot;
          // 슬롯 반환은 스트림 종료(onClose)가 기본이고, 연결이 끊긴 경우를 위해 abort도 한 번 더 구독한다.
          // 반환 함수는 여러 번 불려도 한 번만 반환한다.
          req.signal.addEventListener('abort', slot, { once: true });
          const response = new Response(toEventStream(upstream.body!, provider, { onClose: slot }), {
            headers: {
              ...CORS_HEADERS,
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Cache-Control': 'no-cache',
            },
          });
          releaseSlot = null; // 응답 생성까지 성공했으므로 catch가 다시 반환하지 않게 한다.
          return response;
        }

        const text =
          provider === 'google'
            ? await callGoogle(prompt, resolvedKey)
            : await callAnthropic(prompt, resolvedKey);

        const code = ensureRenderCall(stripCodeFences(text));

        return Response.json({ code }, { headers: CORS_HEADERS });
      } catch (err) {
        releaseSlot?.();
        const { status, error } = toErrorResponse(err instanceof Error ? err.message : '');
        return Response.json({ error }, { status, headers: CORS_HEADERS });
      }
    }

    return Response.json(
      { error: 'Not found' },
      { status: 404, headers: CORS_HEADERS }
    );
  },
});

console.log(`API server running at http://localhost:${server.port}`);
