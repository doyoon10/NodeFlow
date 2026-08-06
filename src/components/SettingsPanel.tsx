import { useSettingsStore } from '../store/settingsStore';
import { useRoadmapStore } from '../store/roadmapStore';

interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const showEdges = useSettingsStore((s) => s.showEdges);
  const nodeArrangement = useSettingsStore((s) => s.nodeArrangement);
  const alwaysShowProgress = useSettingsStore((s) => s.alwaysShowProgress);
  const nodeSizeScale = useSettingsStore((s) => s.nodeSizeScale);
  const labelSizeScale = useSettingsStore((s) => s.labelSizeScale);
  const rigidDragFormation = useSettingsStore((s) => s.rigidDragFormation);
  const setShowEdges = useSettingsStore((s) => s.setShowEdges);
  const setNodeArrangement = useSettingsStore((s) => s.setNodeArrangement);
  const setAlwaysShowProgress = useSettingsStore((s) => s.setAlwaysShowProgress);
  const setNodeSizeScale = useSettingsStore((s) => s.setNodeSizeScale);
  const setLabelSizeScale = useSettingsStore((s) => s.setLabelSizeScale);
  const setRigidDragFormation = useSettingsStore(
    (s) => s.setRigidDragFormation,
  );
  const alignAll = useRoadmapStore((s) => s.alignAll);

  function enableAligned() {
    setNodeArrangement('aligned');
    alignAll(nodeSizeScale);
  }

  return (
    <>
      <div className="settings-panel-backdrop" onClick={onClose} />
      <div className="settings-panel">
        <div className="settings-row">
          <span className="settings-label">연결선</span>
          <div className="settings-segmented">
            <button
              type="button"
              className={showEdges ? 'settings-segment settings-segment-active' : 'settings-segment'}
              onClick={() => setShowEdges(true)}
            >
              표시
            </button>
            <button
              type="button"
              className={!showEdges ? 'settings-segment settings-segment-active' : 'settings-segment'}
              onClick={() => {
                setShowEdges(false);
                alignAll(nodeSizeScale);
              }}
            >
              표시하지 않음
            </button>
          </div>
        </div>

        <div className="settings-row">
          <span className="settings-label">배치</span>
          <div className="settings-segmented">
            <button
              type="button"
              className={
                nodeArrangement === 'free' ? 'settings-segment settings-segment-active' : 'settings-segment'
              }
              onClick={() => setNodeArrangement('free')}
            >
              자유
            </button>
            <button
              type="button"
              className={
                nodeArrangement === 'aligned' ? 'settings-segment settings-segment-active' : 'settings-segment'
              }
              onClick={enableAligned}
            >
              정렬
            </button>
          </div>
        </div>

        <div className="settings-row">
          <span className="settings-label">진행도 표시</span>
          <div className="settings-segmented">
            <button
              type="button"
              className={!alwaysShowProgress ? 'settings-segment settings-segment-active' : 'settings-segment'}
              onClick={() => setAlwaysShowProgress(false)}
            >
              hover 시
            </button>
            <button
              type="button"
              className={alwaysShowProgress ? 'settings-segment settings-segment-active' : 'settings-segment'}
              onClick={() => setAlwaysShowProgress(true)}
            >
              항상 표시
            </button>
          </div>
        </div>

        <div className="settings-row">
          <span className="settings-label">드래그 시 고정</span>
          <div className="settings-segmented">
            <button
              type="button"
              className={
                !rigidDragFormation
                  ? 'settings-segment settings-segment-active'
                  : 'settings-segment'
              }
              onClick={() => setRigidDragFormation(false)}
            >
              끄기
            </button>
            <button
              type="button"
              className={
                rigidDragFormation
                  ? 'settings-segment settings-segment-active'
                  : 'settings-segment'
              }
              onClick={() => setRigidDragFormation(true)}
            >
              켜기
            </button>
          </div>
        </div>

        <div className="settings-row">
          <span className="settings-label">노드 크기</span>
          <input
            type="range"
            min={1}
            max={2}
            step={0.1}
            value={nodeSizeScale}
            onChange={(e) => setNodeSizeScale(Number(e.target.value))}
          />
          <span className="settings-value">{Math.round(nodeSizeScale * 100)}%</span>
        </div>

        <div className="settings-row">
          <span className="settings-label">텍스트 크기</span>
          <input
            type="range"
            min={1}
            max={2}
            step={0.1}
            value={labelSizeScale}
            onChange={(e) => setLabelSizeScale(Number(e.target.value))}
          />
          <span className="settings-value">{Math.round(labelSizeScale * 100)}%</span>
        </div>
      </div>
    </>
  );
}
