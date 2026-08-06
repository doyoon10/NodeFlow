import { useEffect, useRef } from 'react';
import type { ColorLevel, RoadmapNode } from '../types/roadmap';

interface NodeEditPanelProps {
  x: number;
  y: number;
  node: RoadmapNode;
  onChange: (
    style: Partial<Pick<RoadmapNode, 'fillColor' | 'colorLevel'>>,
  ) => void;
  onClose: () => void;
}

export function NodeEditPanel({
  x,
  y,
  node,
  onChange,
  onClose,
}: NodeEditPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node))
        onClose();
    }
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [onClose]);

  return (
    <div ref={panelRef} className="node-edit-panel" style={{ left: x, top: y }}>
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
          type="range"
          min={1}
          max={5}
          step={1}
          value={node.colorLevel}
          onChange={(e) =>
            onChange({ colorLevel: Number(e.target.value) as ColorLevel })
          }
        />
        <span className="settings-value">{node.colorLevel}</span>
      </div>
    </div>
  );
}
