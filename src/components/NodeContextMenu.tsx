import { useEffect, useRef, useState } from 'react';

interface FoldedChild {
  id: string;
  label: string;
}

interface NodeContextMenuProps {
  x: number;
  y: number;
  canPaste: boolean;
  /** 이 노드에 부모가 있고 아직 접혀있지 않을 때만 "접기" 항목을 보여줌. */
  showFold: boolean;
  /** 이 노드의 직속 자식 중 개별 접기(folded)된 것들 — "펼치기" 목록에 하나씩 표시. */
  foldedChildren: FoldedChild[];
  onCopy: () => void;
  onPaste: () => void;
  onRename: () => void;
  onEditColor: () => void;
  onEdit: () => void;
  /** 이 노드 자신(과 하위 트리)을 부모 쪽으로 접음. */
  onFold: () => void;
  /** foldedChildren 중 하나를 골라 다시 펼침. */
  onUnfold: (childId: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function NodeContextMenu({
  x,
  y,
  canPaste,
  showFold,
  foldedChildren,
  onCopy,
  onPaste,
  onRename,
  onEditColor,
  onEdit,
  onFold,
  onUnfold,
  onDelete,
  onClose,
}: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [unfoldListOpen, setUnfoldListOpen] = useState(false);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        onClose();
    }
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [onClose]);

  return (
    <div ref={menuRef} className="context-menu" style={{ left: x, top: y }}>
      <button
        type="button"
        className="context-menu-item"
        onClick={() => {
          onCopy();
          onClose();
        }}
      >
        복사
      </button>
      <button
        type="button"
        className="context-menu-item"
        disabled={!canPaste}
        onClick={() => {
          onPaste();
          onClose();
        }}
      >
        붙여넣기
      </button>
      <div className="context-menu-divider" />
      <button
        type="button"
        className="context-menu-item"
        onClick={() => {
          onRename();
          onClose();
        }}
      >
        이름 바꾸기
      </button>
      <button
        type="button"
        className="context-menu-item"
        onClick={() => {
          onEditColor();
          onClose();
        }}
      >
        색상
      </button>
      <button
        type="button"
        className="context-menu-item"
        onClick={() => {
          onEdit();
          onClose();
        }}
      >
        편집
      </button>
      {showFold && (
        <button
          type="button"
          className="context-menu-item"
          onClick={() => {
            onFold();
            onClose();
          }}
        >
          접기
        </button>
      )}
      {foldedChildren.length > 0 && (
        <>
          <button
            type="button"
            className="context-menu-item"
            onClick={() => setUnfoldListOpen((open) => !open)}
          >
            펼치기 {unfoldListOpen ? '▴' : '▾'}
          </button>
          {unfoldListOpen && (
            <div className="context-menu-sublist">
              {foldedChildren.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  className="context-menu-item context-menu-subitem"
                  onClick={() => {
                    onUnfold(child.id);
                    onClose();
                  }}
                >
                  {child.label || '제목 없음'}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className="context-menu-divider" />
      <button
        type="button"
        className="context-menu-item context-menu-item-danger"
        onClick={() => {
          onDelete();
          onClose();
        }}
      >
        삭제
      </button>
    </div>
  );
}
