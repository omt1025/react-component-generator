import { memo, useState } from 'react';
import type { GeneratedComponent } from '../types';
import { LivePreview } from './LivePreview';
import { CodeView } from './CodeView';

interface ComponentCardProps {
  component: GeneratedComponent;
  onRemove: (id: string) => void;
  onRegenerate: (prompt: string) => void;
  isLoading: boolean;
  /** true면 코드가 생성되는 중이다: 코드 탭을 고정해 보여주고 조작을 막는다. */
  streaming?: boolean;
}

type Tab = 'preview' | 'code';

// memo: 스트리밍 중 델타마다 App이 다시 렌더돼도 props가 같은 기존 카드는 다시 그리지 않는다.
export const ComponentCard = memo(function ComponentCard({
  component,
  onRemove,
  onRegenerate,
  isLoading,
  streaming = false,
}: ComponentCardProps) {
  const [selectedTab, setActiveTab] = useState<Tab>('preview');
  const activeTab: Tab = streaming ? 'code' : selectedTab;
  const [previewKey, setPreviewKey] = useState(0);
  const createdAt = component.createdAt.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <article className="win component-card">
      <div className="win-title">
        <h3 title={component.prompt}>{component.prompt}</h3>
      </div>
      <div className="card-header">
        {streaming ? (
          <span className="card-time card-time--streaming" role="status">
            코드 생성 중...
          </span>
        ) : (
          <span className="card-time">{createdAt}에 생성</span>
        )}
        <div className="card-actions">
          <button
            className="btn-refresh"
            onClick={() => setPreviewKey((k) => k + 1)}
            disabled={streaming}
            title="미리보기 새로고침"
            aria-label="미리보기 새로고침"
          >
            ↻
          </button>
          <button
            className="btn-regenerate"
            onClick={() => onRegenerate(component.prompt)}
            disabled={isLoading}
          >
            {isLoading ? '생성 중...' : '재생성'}
          </button>
          <button
            className="btn-remove"
            onClick={() => onRemove(component.id)}
            disabled={streaming}
          >
            삭제
          </button>
        </div>
      </div>
      <div className="card-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={activeTab === 'preview'}
          disabled={streaming}
          className={`tab ${activeTab === 'preview' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('preview')}
        >
          미리보기
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'code'}
          className={`tab ${activeTab === 'code' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('code')}
        >
          코드
        </button>
      </div>
      <div className="card-content">
        {activeTab === 'preview' ? (
          <LivePreview key={previewKey} code={component.code} />
        ) : (
          <CodeView code={component.code} follow={streaming} />
        )}
      </div>
    </article>
  );
});
