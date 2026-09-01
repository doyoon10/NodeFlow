import { useEffect, useRef } from 'react';
import type { ColorLevel, RoadmapNode } from '../types/roadmap';

interface NodeColorPopupProps {
  x: number;
  y: number;
  node: RoadmapNode;
  onChange: (
    style: Partial<Pick<RoadmapNode, 'fillColor' | 'colorLevel'>>,
  ) => void;
  onClose: () => void;
}

/** 우클릭 메뉴의 "색상"으로 여는 작은 팝업 — 채우기 색상 + 색 진하기(1~5, 숫자 입력)만. */
export function NodeColorPopup({
  x,
  y,
  node,
  onChange,
  onClose,
}: NodeColorPopupProps) {
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (popupRef.current && !popupRef.current.contains(e.target as Node))
        onClose();
    }
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [onClose]);

  function commitColorLevel(raw: string) {
    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(5, Math.max(1, parsed)) as ColorLevel;
    onChange({ colorLevel: clamped });
  }

  return (
    <div ref={popupRef} className="node-color-popup" style={{ left: x, top: y }}>
      <div className="settings-row">
        <span className="settings-label">채우기</span>
        <input
          type="color"
          className="node-edit-color-input"
          value={node.fillColor}
          onChange={(e) => onChange({ fillColor: e.target.value })}
        />
      </div>

      <div className="settings-row">
        <span className="settings-label">색 진하기</span>
        <input
          type="number"
          className="node-color-level-input"
          min={1}
          max={5}
          step={1}
          value={node.colorLevel}
          onChange={(e) => commitColorLevel(e.target.value)}
        />
      </div>
    </div>
  );
}
