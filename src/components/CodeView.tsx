import { useEffect, useRef, useState } from 'react';

interface CodeViewProps {
  code: string;
  /** true면 코드가 늘어날 때마다 맨 아래로 스크롤한다 (스트리밍 중 사용). */
  follow?: boolean;
}

const STICK_THRESHOLD_PX = 24;

export function CodeView({ code, follow = false }: CodeViewProps) {
  const [copied, setCopied] = useState(false);
  const blockRef = useRef<HTMLPreElement>(null);

  // 사용자가 맨 아래 근처에 있을 때만 따라간다. 위로 스크롤해 읽는 중이면 끌어내리지 않는다.
  const stickToBottomRef = useRef(true);

  const handleScroll = () => {
    const block = blockRef.current;
    if (!block) return;
    stickToBottomRef.current =
      block.scrollHeight - block.scrollTop - block.clientHeight <= STICK_THRESHOLD_PX;
  };

  useEffect(() => {
    if (follow && stickToBottomRef.current && blockRef.current) {
      blockRef.current.scrollTop = blockRef.current.scrollHeight;
    }
  }, [code, follow]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="code-panel">
      <div className="panel-header">
        <span>React 컴포넌트 코드</span>
        <button className="btn-copy" onClick={handleCopy}>
          {copied ? '복사됨!' : '복사'}
        </button>
      </div>
      <pre className="code-block" ref={blockRef} onScroll={handleScroll}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
