import { useEffect, useRef } from 'react';

interface NodeContextMenuProps {
  x: number;
  y: number;
  canPaste: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onRename: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function NodeContextMenu({
  x,
  y,
  canPaste,
  onCopy,
  onPaste,
  onRename,
  onEdit,
  onDelete,
  onClose,
}: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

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
          onEdit();
          onClose();
        }}
      >
        편집
      </button>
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
