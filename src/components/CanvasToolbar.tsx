import { useState } from 'react';
import { useViewportStore } from '../store/viewportStore';
import { useRoadmapStore } from '../store/roadmapStore';
import {
  IconSettings,
  IconPlus,
  IconMinus,
  IconCenterTarget,
  IconUndo,
  IconRedo,
  IconCollapseAll,
  IconExpandAll,
} from './icons';
import { SettingsPanel } from './SettingsPanel';

export function CanvasToolbar() {
  const requestCommand = useViewportStore((s) => s.requestCommand);
  const undo = useRoadmapStore((s) => s.undo);
  const redo = useRoadmapStore((s) => s.redo);
  const canUndo = useRoadmapStore((s) => s.past.length > 0);
  const canRedo = useRoadmapStore((s) => s.future.length > 0);
  const nodes = useRoadmapStore((s) => s.nodes);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const collapsibleNodes = Object.values(nodes).filter(
    (n) => n.childIds.length > 0,
  );
  const allCollapsed =
    collapsibleNodes.length > 0 && collapsibleNodes.every((n) => n.collapsed);

  return (
    <div className="canvas-toolbar">
      <div
        className="toolbar-panel toolbar-group"
        style={{ position: 'relative' }}
      >
        <button
          type="button"
          className="icon-button"
          title="설정"
          onClick={() => setSettingsOpen((v) => !v)}
        >
          <IconSettings />
        </button>
        {settingsOpen && (
          <SettingsPanel onClose={() => setSettingsOpen(false)} />
        )}
      </div>

      <div className="toolbar-panel toolbar-group">
        <button
          type="button"
          className="icon-button"
          onClick={() => requestCommand('zoom-in')}
          title="확대"
        >
          <IconPlus />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() =>
            requestCommand(allCollapsed ? 'expand-all' : 'collapse-all')
          }
          title={allCollapsed ? '모든 노드 펼치기' : '모든 노드 접기'}
        >
          {allCollapsed ? <IconExpandAll /> : <IconCollapseAll />}
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => requestCommand('center-root')}
          title="루트 노드를 화면 중앙으로"
        >
          <IconCenterTarget />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => requestCommand('zoom-out')}
          title="축소"
        >
          <IconMinus />
        </button>
      </div>

      <div className="toolbar-panel toolbar-group">
        <button
          type="button"
          className="icon-button"
          title="실행 취소"
          onClick={undo}
          disabled={!canUndo}
        >
          <IconUndo />
        </button>
        <div className="toolbar-divider" />
        <button
          type="button"
          className="icon-button"
          title="다시 실행"
          onClick={redo}
          disabled={!canRedo}
        >
          <IconRedo />
        </button>
      </div>
    </div>
  );
}
