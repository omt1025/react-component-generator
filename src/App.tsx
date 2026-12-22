import { useState, useEffect, useCallback } from 'react';
import { PromptInput } from './components/PromptInput';
import { ComponentCard } from './components/ComponentCard';
import { useComponentGenerator } from './hooks/useComponentGenerator';
import { usePersistentState } from './hooks/usePersistentState';
import { addToHistory } from './utils/promptHistory';
import type { Provider } from './types';
import './App.css';

const PROVIDER_CONFIG = {
  anthropic: { label: 'Anthropic', placeholder: 'sk-ant-...' },
  google: { label: 'Google', placeholder: 'AIza...' },
} as const;

const parseString = (raw: unknown) => (typeof raw === 'string' ? raw : undefined);

const parseProvider = (raw: unknown): Provider | undefined =>
  typeof raw === 'string' && raw in PROVIDER_CONFIG ? (raw as Provider) : undefined;

const parseHistory = (raw: unknown) =>
  Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : undefined;

function App() {
  const [apiKey, setApiKey] = usePersistentState('rcg:apiKey', '', parseString);
  const [showKey, setShowKey] = useState(false);
  const [provider, setProvider] = usePersistentState<Provider>('rcg:provider', 'google', parseProvider);
  const [history, setHistory] = usePersistentState<string[]>('rcg:history', [], parseHistory);
  const [envKeys, setEnvKeys] = useState<Record<Provider, boolean>>({
    anthropic: false,
    google: false,
  });
  const { components, streaming, isLoading, error, generate, removeComponent, clearAll } =
    useComponentGenerator();

  useEffect(() => {
    fetch('/api/config')
      .then((res) => res.json())
      .then((data) => setEnvKeys(data.envKeys))
      .catch(() => {});
  }, []);

  const hasEnvKey = envKeys[provider];

  // 카드(memo)에 넘기는 콜백이라 deps가 같을 땐 같은 참조를 유지한다.
  const handleGenerate = useCallback(
    (prompt: string) => {
      if (!apiKey.trim() && !hasEnvKey) {
        alert(`${PROVIDER_CONFIG[provider].label} API 키를 입력하거나 .env에 설정해주세요.`);
        return;
      }
      setHistory((prev) => addToHistory(prev, prompt));
      generate(prompt, apiKey || undefined, provider);
    },
    [apiKey, hasEnvKey, provider, generate, setHistory],
  );

  const handleProviderChange = (newProvider: Provider) => {
    setProvider(newProvider);
    setApiKey('');
  };

  const activeProvider = PROVIDER_CONFIG[provider].label;

  return (
    <div className="app">
      <header className="menubar">
        <div className="menubar-brand">
          <span className="brand-mark" aria-hidden="true">RC</span>
          <span>컴포넌트 생성기</span>
        </div>
        <div className="menubar-status" aria-label="현재 작업 상태">
          <span>Provider: {activeProvider}</span>
          <span>컴포넌트 {components.length}개</span>
        </div>
      </header>

      <div className="desktop">
        <div className="intro">
          <h1>프롬프트로 만드는 UI 워크벤치</h1>
          <p>요청을 입력하면 React 컴포넌트가 새 창으로 열립니다. 바로 미리보고, 코드를 복사하세요.</p>
        </div>

        <main className="workspace">
          <section className="win composer-panel" aria-labelledby="composer-title">
            <div className="win-title">
              <h2 id="composer-title">새 컴포넌트</h2>
            </div>
            <div className="win-body">
              <PromptInput onGenerate={handleGenerate} isLoading={isLoading} history={history} />
            </div>
          </section>

          <aside className="win settings-panel" aria-labelledby="settings-title">
            <div className="win-title">
              <h2 id="settings-title">실행 설정</h2>
            </div>
            <div className="win-body">
              <div className="provider-select">
                <label htmlFor="provider">Provider</label>
                <select
                  id="provider"
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value as Provider)}
                >
                  {Object.entries(PROVIDER_CONFIG).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="api-key-input">
                <label htmlFor="api-key">API Key</label>
                <div className="api-key-field">
                  <input
                    id="api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      hasEnvKey
                        ? '서버 키 사용 중 (직접 입력으로 덮어쓰기 가능)'
                        : PROVIDER_CONFIG[provider].placeholder
                    }
                  />
                  <button
                    className="btn-toggle-key"
                    onClick={() => setShowKey(!showKey)}
                    type="button"
                  >
                    {showKey ? '숨기기' : '보기'}
                  </button>
                </div>
                <p className={`key-status ${hasEnvKey ? 'key-status--ready' : ''}`}>
                  {hasEnvKey ? '.env 키가 연결되어 있습니다.' : '직접 입력하거나 서버 환경변수를 설정하세요.'}
                </p>
              </div>
            </div>
          </aside>
        </main>

        {error && (
          <div className="error-banner" role="alert">
            <span className="error-icon" aria-hidden="true">!</span>
            <p>{error}</p>
          </div>
        )}

        <section className="results-section" aria-label="생성된 컴포넌트">
          {components.length > 0 && (
            <div className="results-header">
              <h2>생성된 컴포넌트 {components.length}개</h2>
              <button className="btn-clear" onClick={clearAll}>
                전체 삭제
              </button>
            </div>
          )}

          {components.length === 0 && !isLoading && (
            <div className="win empty-state">
              <div className="win-title">
                <h2>비어 있음</h2>
              </div>
              <div className="win-body empty-body">
                <div className="empty-preview" aria-hidden="true">
                  <div className="empty-card empty-card--primary" />
                  <div className="empty-card" />
                  <div className="empty-card empty-card--wide" />
                </div>
                <div className="empty-copy">
                  <h2>아직 만든 컴포넌트가 없어요.</h2>
                  <p>위 입력창에 만들고 싶은 UI를 적거나 예시를 골라 생성해보세요.</p>
                </div>
              </div>
            </div>
          )}

          {isLoading && !streaming?.code && (
            <div className="win loading-card" role="status">
              <div className="win-title">
                <h2>생성 중</h2>
              </div>
              <div className="win-body">
                <p>컴포넌트를 생성하고 있습니다...</p>
                <div className="progress" aria-hidden="true" />
              </div>
            </div>
          )}

          <div className="results-grid">
            {streaming?.code && (
              <ComponentCard
                key="streaming"
                component={{
                  id: 'streaming',
                  prompt: streaming.prompt,
                  code: streaming.code,
                  createdAt: new Date(),
                }}
                onRemove={removeComponent}
                onRegenerate={handleGenerate}
                isLoading={isLoading}
                streaming
              />
            )}
            {components.map((component) => (
              <ComponentCard
                key={component.id}
                component={component}
                onRemove={removeComponent}
                onRegenerate={handleGenerate}
                isLoading={isLoading}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
