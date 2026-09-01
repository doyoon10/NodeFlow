import { useState } from 'react';
import type { RoadmapNode } from '../types/roadmap';
import { renderMarkdown } from '../lib/markdown';

interface NodeDocumentPanelProps {
  node: RoadmapNode;
  onChangeLabel: (label: string) => void;
  onChangeContent: (content: string) => void;
  onClose: () => void;
}

/** 노션 페이지처럼 노드마다 딸린 마크다운 문서를 오른쪽 사이드바에서 쓰고 미리 볼 수 있게 함. */
export function NodeDocumentPanel({
  node,
  onChangeLabel,
  onChangeContent,
  onClose,
}: NodeDocumentPanelProps) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');

  return (
    <div className="doc-panel">
      <div className="doc-panel-header">
        <input
          type="text"
          className="doc-panel-title"
          value={node.label}
          onChange={(e) => onChangeLabel(e.target.value)}
          placeholder="제목 없음"
        />
        <button
          type="button"
          className="icon-button"
          title="닫기"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div className="doc-panel-tabs">
        <button
          type="button"
          className={
            mode === 'write'
              ? 'settings-segment settings-segment-active'
              : 'settings-segment'
          }
          onClick={() => setMode('write')}
        >
          작성
        </button>
        <button
          type="button"
          className={
            mode === 'preview'
              ? 'settings-segment settings-segment-active'
              : 'settings-segment'
          }
          onClick={() => setMode('preview')}
        >
          미리보기
        </button>
      </div>

      {mode === 'write' ? (
        <textarea
          className="doc-panel-textarea"
          value={node.content ?? ''}
          onChange={(e) => onChangeContent(e.target.value)}
          placeholder={'# 제목\n\n**굵게**, *기울임*, - 목록 같은 마크다운 서식을 쓸 수 있어요.'}
        />
      ) : (
        <div
          className="doc-panel-preview"
          // renderMarkdown이 입력을 먼저 HTML 이스케이프한 뒤에만 태그를 삽입하므로 안전함.
          dangerouslySetInnerHTML={{
            __html: node.content
              ? renderMarkdown(node.content)
              : '<p class="doc-panel-preview-empty">아직 내용이 없어요.</p>',
          }}
        />
      )}
    </div>
  );
}
