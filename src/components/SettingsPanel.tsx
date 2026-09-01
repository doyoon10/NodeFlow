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
  const freezeAligned = useRoadmapStore((s) => s.freezeAligned);

  function enableAligned() {
    // alignAll이 되돌리기 스냅샷에 "전환 직전" 배치 모드(free)를 같이 남겨야 하므로,
    // 모드를 바꾸기 전에 먼저 호출해야 한다 — 순서가 바뀌면 Ctrl+Z 했을 때 위치는
    // 되돌아가도 모드가 aligned로 남아서 노드가 겹쳐 보인다.
    alignAll(nodeSizeScale);
    setNodeArrangement('aligned');
  }

  function enableFree() {
    // 정렬 모드에서 보이던 모양은 화면에서만 클램프/겹침-회피가 적용된 표시 좌표라, 저장된
    // 좌표는 다를 수 있다. 이미 자유 모드면 저장 좌표를 건드릴 필요가 없고(오히려 자유롭게
    // 멀리 둔 노드를 부모 범위로 당겨버리는 부작용이 생김), 정렬 → 자유로 전환할 때만
    // 지금 보이는 모양을 그대로 저장 좌표로 확정해서 모양이 안 흐트러지게 한다.
    if (nodeArrangement === 'aligned') freezeAligned(nodeSizeScale);
    setNodeArrangement('free');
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
                alignAll(nodeSizeScale);
                setShowEdges(false);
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
              onClick={enableFree}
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
