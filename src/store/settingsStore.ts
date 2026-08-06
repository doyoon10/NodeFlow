import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** 'free': 어디로든 자유 이동. 'aligned': 부모 중심에서 일정 범위 밖으로 못 나감. */
export type NodeArrangement = 'free' | 'aligned';

interface SettingsStore {
  /** true: 부모-자식 연결선을 그림. false: 선을 숨김. (배치 방식과는 별개 설정) */
  showEdges: boolean;
  /** 노드 배치 방식. */
  nodeArrangement: NodeArrangement;
  /** true: 진행도 게이지를 hover 없이 항상 표시. */
  alwaysShowProgress: boolean;
  /** 노드 전체 크기 배율 (1.0 = 기본). */
  nodeSizeScale: number;
  /** 라벨 텍스트 크기 배율 (1.0 = 기본). */
  labelSizeScale: number;
  /** true: 드래그로 아무 노드끼리나(같은 크기여도) 연결 가능, 겹침 방지 없음. false: 연결 안 되고 항상 서로 안 겹침. */
  connectMode: boolean;
  /**
   * true: 상위 노드를 드래그하면 하위 트리 전체가 모양이 안 변하고 고정된 대형으로 같이 이동.
   * false: 드래그한 노드만 움직이고(접힌 노드는 예외) 하위 노드는 제자리에 남음 — 예전 동작.
   */
  rigidDragFormation: boolean;
  setShowEdges: (value: boolean) => void;
  setNodeArrangement: (value: NodeArrangement) => void;
  setAlwaysShowProgress: (value: boolean) => void;
  setNodeSizeScale: (value: number) => void;
  setLabelSizeScale: (value: number) => void;
  setConnectMode: (value: boolean) => void;
  setRigidDragFormation: (value: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      showEdges: true,
      nodeArrangement: 'aligned',
      alwaysShowProgress: false,
      nodeSizeScale: 1,
      labelSizeScale: 1,
      connectMode: false,
      rigidDragFormation: true,
      setShowEdges: (value) =>
        set((state) => ({
          showEdges: value,
          // 선을 숨기면 기본적으로 정렬(부모 범위 제한) 배치로 전환.
          nodeArrangement: value ? state.nodeArrangement : 'aligned',
        })),
      setNodeArrangement: (value) => set({ nodeArrangement: value }),
      setAlwaysShowProgress: (value) => set({ alwaysShowProgress: value }),
      setNodeSizeScale: (value) => set({ nodeSizeScale: value }),
      setLabelSizeScale: (value) => set({ labelSizeScale: value }),
      setConnectMode: (value) => set({ connectMode: value }),
      setRigidDragFormation: (value) => set({ rigidDragFormation: value }),
    }),
    { name: 'ripple-settings' },
  ),
);
