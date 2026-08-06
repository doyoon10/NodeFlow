import { useEffect, useRef, useState } from 'react';
import type { SizeLevel } from '../types/roadmap';
import { SIZE_LEVEL_DIAMETER } from '../types/roadmap';
import { IconAddPlus } from './icons';

/** 노드 추가 크기 선택기의 원 미리보기 지름(px) — 실제 노드 지름을 그대로 쓰면 49px 셀에 꽉 차서 살짝 줄임. */
const ADD_SIZE_PREVIEW_SCALE = 0.72;
const SIZE_LEVELS: SizeLevel[] = [3, 2, 1];

interface AddNodeButtonProps {
  onAdd: (sizeLevel: SizeLevel) => void;
}

export function AddNodeButton({ onAdd }: AddNodeButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node))
        setOpen(false);
    }
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div
        className={
          open ? 'node-size-picker node-size-picker-open' : 'node-size-picker'
        }
      >
        {SIZE_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            className="node-size-option"
            title={`${level}단계 크기 노드 추가`}
            onClick={() => {
              onAdd(level);
              setOpen(false);
            }}
          >
            <span
              className="node-size-dot"
              style={{
                width: SIZE_LEVEL_DIAMETER[level] * ADD_SIZE_PREVIEW_SCALE,
                height: SIZE_LEVEL_DIAMETER[level] * ADD_SIZE_PREVIEW_SCALE,
              }}
            />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="bottom-toolbar-button"
        title="노드 추가"
        onClick={() => setOpen((v) => !v)}
      >
        <IconAddPlus />
      </button>
    </div>
  );
}
