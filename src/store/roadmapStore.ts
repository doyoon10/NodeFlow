import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Position,
  RoadmapNode,
  RoadmapState,
  SizeLevel,
} from '../types/roadmap';
import { SIZE_LEVEL_DIAMETER } from '../types/roadmap';
import { useSettingsStore } from './settingsStore';

/** 새 노드 추가 시 sizeLevel별 기본 색상 — 시드 데이터의 단계별 색 배합과 맞춤. */
const NEW_NODE_STYLE: Record<
  SizeLevel,
  {
    colorLevel: RoadmapNode['colorLevel'];
    fillColor: string;
    borderColor: string;
  }
> = {
  1: { colorLevel: 3, fillColor: '#7a7a7a', borderColor: '#a2a2a2' },
  2: { colorLevel: 4, fillColor: '#a9a9a9', borderColor: '#d1d1d1' },
  3: { colorLevel: 5, fillColor: '#bcbcbc', borderColor: '#ffffff' },
};

/** 되돌리기/다시실행 한 단계에 저장하는 스냅샷. */
interface RoadmapSnapshot {
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
}

/** 히스토리 스택 최대 길이 — 넘어가면 가장 오래된 항목부터 버림. */
const MAX_HISTORY = 50;

/** 실제 변경이 일어나기 직전 상태를 히스토리에 쌓고 future(다시실행)는 비움. */
function pushHistory(state: {
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
  past: RoadmapSnapshot[];
}): { past: RoadmapSnapshot[]; future: RoadmapSnapshot[] } {
  const snapshot: RoadmapSnapshot = {
    nodes: state.nodes,
    rootIds: state.rootIds,
  };
  return { past: [...state.past, snapshot].slice(-MAX_HISTORY), future: [] };
}

interface RoadmapStore extends RoadmapState {
  /** 노드를 옮기면 하위 트리 전체가 부모와 완전히 고정된 대형으로(dx, dy 그대로) 같이 이동. */
  moveNode: (id: string, x: number, y: number) => void;
  toggleCollapsed: (id: string) => void;
  /** 자식이 있는 노드 전부를 한 번에 접거나(true) 펼침(false). */
  setAllCollapsed: (collapsed: boolean) => void;
  /**
   * 히스토리를 쌓지 않고 노드 하나의 collapsed만 바꿈 — "모두 펼치기"처럼 여러 노드를
   * 순차 애니메이션으로 이어붙일 때, 단계마다 되돌리기 스택이 쌓이지 않게 하기 위해 씀.
   * 호출하는 쪽이 시작 전에 checkpoint()를 한 번 찍어야 함.
   */
  setNodeCollapsed: (id: string, collapsed: boolean) => void;
  /** 자식이 없는(리프) 노드의 완료 여부 토글 — sizeLevel과 무관하게 자식이 없으면 리프로 취급. */
  toggleCompleted: (id: string) => void;
  /** 노드 라벨(이름) 수정. */
  setNodeLabel: (id: string, label: string) => void;
  /**
   * 노드 편집 패널에서 색상을 수정 — 히스토리를 쌓지 않으므로(색상 드래그 대응)
   * 호출하는 쪽이 편집 세션 시작 시 checkpoint()를 한 번 찍어야 함.
   */
  setNodeStyle: (
    id: string,
    style: Partial<Pick<RoadmapNode, 'fillColor' | 'colorLevel'>>,
  ) => void;
  /** 항상 독립된 새 루트 노드를 추가. 새로 만들어진 노드의 id를 반환. */
  addNode: (sizeLevel: SizeLevel) => string;
  /** 노드와 그 하위 트리 전체를 삭제(부모의 childIds/rootIds에서도 제거). */
  deleteNode: (id: string) => void;
  /** 두 노드를 부모-자식으로 편입. sizeLevel이 더 큰 쪽이 항상 부모가 됨. */
  /** 연결에 성공하면 true, 이미 연결돼 있거나 순환 구조라 거부되면 false. */
  connectNodes: (nodeAId: string, nodeBId: string) => boolean;
  /** 부모-자식 관계인 두 노드의 연결을 끊음(자식은 새 root가 됨). 관계가 아니면 false. */
  disconnectNodes: (nodeAId: string, nodeBId: string) => boolean;
  /** 클립보드: 복사된 노드 + 하위 트리 전체 (원본 id 기준, root가 [0]). */
  clipboard: RoadmapNode[] | null;
  copySubtree: (id: string) => void;
  pasteClipboard: () => void;
  /** "정렬" 배치 모드로 전환할 때, 모든 노드를 부모 주위에 부채꼴로 즉시 재배치. */
  alignAll: (nodeSizeScale: number) => void;

  /** 되돌리기/다시실행 스택. */
  past: RoadmapSnapshot[];
  future: RoadmapSnapshot[];
  undo: () => void;
  redo: () => void;
  /**
   * 드래그처럼 moveNode가 짧은 시간에 연속으로 여러 번 호출되는 변경은, 호출마다 히스토리를
   * 쌓으면 되돌리기 한 번에 1px씩만 되돌아가게 되어 쓸모가 없다. 그래서 moveNode 자체는 히스토리를
   * 안 쌓고, 드래그 시작 시점에 딱 한 번 이걸 호출해서 "드래그 전" 상태를 스냅샷으로 남긴다.
   */
  checkpoint: () => void;
}

function createSeedNodes(): Record<string, RoadmapNode> {
  const nodeList: RoadmapNode[] = [
    {
      id: 'root',
      label: '개발 로드맵',
      shape: 'circle',
      sizeLevel: 3,
      colorLevel: 5,
      fillColor: '#bcbcbc',
      borderColor: '#ffffff',
      position: { x: 420, y: 300 },
      parentId: null,
      childIds: ['feature-a', 'feature-b'],
      collapsed: false,
      completed: false,
    },
    {
      id: 'feature-a',
      label: '노드 렌더링',
      shape: 'circle',
      sizeLevel: 2,
      colorLevel: 4,
      fillColor: '#a9a9a9',
      borderColor: '#d1d1d1',
      position: { x: 260, y: 400 },
      parentId: 'root',
      childIds: ['task-a1', 'task-a2'],
      collapsed: false,
      completed: false,
    },
    {
      id: 'feature-b',
      label: '계층 구조',
      shape: 'circle',
      sizeLevel: 2,
      colorLevel: 4,
      fillColor: '#a9a9a9',
      borderColor: '#d1d1d1',
      position: { x: 560, y: 200 },
      parentId: 'root',
      childIds: ['task-b1'],
      collapsed: false,
      completed: false,
    },
    {
      id: 'task-a1',
      label: '도형 렌더러',
      shape: 'circle',
      sizeLevel: 1,
      colorLevel: 3,
      fillColor: '#7a7a7a',
      borderColor: '#a2a2a2',
      position: { x: 160, y: 460 },
      parentId: 'feature-a',
      childIds: [],
      collapsed: false,
      completed: true,
    },
    {
      id: 'task-a2',
      label: '드래그 이동',
      shape: 'circle',
      sizeLevel: 1,
      colorLevel: 3,
      fillColor: '#7a7a7a',
      borderColor: '#a2a2a2',
      position: { x: 230, y: 490 },
      parentId: 'feature-a',
      childIds: [],
      collapsed: false,
      completed: false,
    },
    {
      id: 'task-b1',
      label: '흡수/확장',
      shape: 'circle',
      sizeLevel: 1,
      colorLevel: 3,
      fillColor: '#7a7a7a',
      borderColor: '#a2a2a2',
      position: { x: 650, y: 140 },
      parentId: 'feature-b',
      childIds: [],
      collapsed: false,
      completed: false,
    },
  ];

  return Object.fromEntries(nodeList.map((node) => [node.id, node]));
}

export const useRoadmapStore = create<RoadmapStore>()(
  persist(
    (set) => ({
      nodes: createSeedNodes(),
      rootIds: ['root'],
      clipboard: null,
      past: [],
      future: [],
      moveNode: (id, x, y) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node) return state;

          const nodes = {
            ...state.nodes,
            [id]: { ...node, position: { x, y } },
          };

          // 하위 트리 전체를 같은 만큼(dx, dy) 그대로 이동시켜서, 선을 따라 다시 배치되는 게
          // 아니라 부모와 완전히 고정된 대형으로 x, y만 평행이동하게 함 — "드래그 시 하위 노드
          // 고정" 설정이 꺼져 있으면 접힌 노드(숨은 하위 트리)일 때만 이렇게 하고, 펼쳐진 노드는
          // 예전처럼 드래그한 노드만 움직이고 하위는 제자리에 남긴다.
          const rigidDragFormation =
            useSettingsStore.getState().rigidDragFormation;
          if (node.childIds.length > 0 && (node.collapsed || rigidDragFormation)) {
            const dx = x - node.position.x;
            const dy = y - node.position.y;

            function collectDescendantIds(n: RoadmapNode): string[] {
              const ids: string[] = [];
              for (const childId of n.childIds) {
                const child = state.nodes[childId];
                if (!child) continue;
                ids.push(childId, ...collectDescendantIds(child));
              }
              return ids;
            }

            const descendantIds = collectDescendantIds(node);

            // 하위 트리는 부모와 완전히 고정된 대형으로 움직여야 하므로(dx, dy 그대로),
            // 겹침 회피로 인해 서로의 상대 위치가 흐트러지지 않게 충돌 밀어내기는 적용하지 않는다.
            for (const descendantId of descendantIds) {
              const descendant = state.nodes[descendantId];
              if (!descendant) continue;

              const sx = descendant.position.x + dx;
              const sy = descendant.position.y + dy;

              nodes[descendantId] = {
                ...descendant,
                position: { x: sx, y: sy },
              };
            }
          }

          return { nodes };
        }),
      toggleCollapsed: (id) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || node.childIds.length === 0) return state;
          return {
            ...pushHistory(state),
            nodes: {
              ...state.nodes,
              [id]: { ...node, collapsed: !node.collapsed },
            },
          };
        }),
      setAllCollapsed: (collapsed) =>
        set((state) => {
          const nodes = { ...state.nodes };
          let changed = false;
          for (const id in nodes) {
            const node = nodes[id];
            if (node.childIds.length > 0 && node.collapsed !== collapsed) {
              nodes[id] = { ...node, collapsed };
              changed = true;
            }
          }
          if (!changed) return state;
          return { ...pushHistory(state), nodes };
        }),
      setNodeCollapsed: (id, collapsed) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || node.collapsed === collapsed) return state;
          return {
            nodes: { ...state.nodes, [id]: { ...node, collapsed } },
          };
        }),
      toggleCompleted: (id) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || node.childIds.length > 0) return state;
          return {
            ...pushHistory(state),
            nodes: {
              ...state.nodes,
              [id]: { ...node, completed: !node.completed },
            },
          };
        }),
      setNodeLabel: (id, label) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || node.label === label) return state;
          return {
            ...pushHistory(state),
            nodes: { ...state.nodes, [id]: { ...node, label } },
          };
        }),
      // 색상 피커를 드래그하는 동안 매 입력마다 히스토리가 쌓이면 안 되므로(체크포인트 패턴과
      // 동일하게) 히스토리를 안 쌓음 — 편집 패널을 여는 쪽에서 세션 시작 시 checkpoint()를 찍는다.
      setNodeStyle: (id, style) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node) return state;
          return {
            nodes: { ...state.nodes, [id]: { ...node, ...style } },
          };
        }),
      addNode: (sizeLevel) => {
        const id = crypto.randomUUID();
        set((state) => {
          // 기존 루트들 평균 위치 주변에, 루트 개수만큼 각도를 틀어가며 겹치지 않게 배치.
          const rootCount = state.rootIds.length;
          const avg = state.rootIds.reduce(
            (acc, rootId) => {
              const n = state.nodes[rootId];
              return n
                ? { x: acc.x + n.position.x, y: acc.y + n.position.y }
                : acc;
            },
            { x: 0, y: 0 },
          );
          const base =
            rootCount > 0
              ? { x: avg.x / rootCount, y: avg.y / rootCount }
              : { x: 420, y: 300 };
          const angle = rootCount * 0.9;
          const radius = 220;
          const position = {
            x: base.x + Math.cos(angle) * radius,
            y: base.y + Math.sin(angle) * radius,
          };

          const style = NEW_NODE_STYLE[sizeLevel];
          const newNode: RoadmapNode = {
            id,
            label: '새 노드',
            shape: 'circle',
            sizeLevel,
            colorLevel: style.colorLevel,
            fillColor: style.fillColor,
            borderColor: style.borderColor,
            position,
            parentId: null,
            childIds: [],
            collapsed: false,
            completed: false,
          };

          return {
            ...pushHistory(state),
            nodes: { ...state.nodes, [id]: newNode },
            rootIds: [...state.rootIds, id],
          };
        });
        return id;
      },
      deleteNode: (id) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node) return state;

          function collectSubtreeIds(n: RoadmapNode): string[] {
            const ids = [n.id];
            for (const childId of n.childIds) {
              const child = state.nodes[childId];
              if (child) ids.push(...collectSubtreeIds(child));
            }
            return ids;
          }
          const idsToDelete = new Set(collectSubtreeIds(node));

          const nodes = { ...state.nodes };
          for (const deletedId of idsToDelete) delete nodes[deletedId];

          if (node.parentId) {
            const parent = nodes[node.parentId];
            if (parent) {
              nodes[parent.id] = {
                ...parent,
                childIds: parent.childIds.filter((childId) => childId !== id),
              };
            }
          }

          const rootIds = state.rootIds.filter(
            (rootId) => !idsToDelete.has(rootId),
          );

          return { ...pushHistory(state), nodes, rootIds };
        }),
      connectNodes: (nodeAId, nodeBId) => {
        let connected = false;
        set((state) => {
          const a = state.nodes[nodeAId];
          const b = state.nodes[nodeBId];
          if (!a || !b || a.id === b.id) return state;

          // 크기가 다르면 큰 쪽이 항상 부모. 같으면 드래그해서 놓은 대상(b)이 부모가 됨.
          const [parent, child] = a.sizeLevel > b.sizeLevel ? [a, b] : [b, a];
          if (child.parentId === parent.id) return state;

          // child가 이미 parent의 조상이면 연결 시 순환 구조가 되므로 거부.
          let ancestor = state.nodes[parent.id];
          while (ancestor?.parentId) {
            if (ancestor.parentId === child.id) return state;
            ancestor = state.nodes[ancestor.parentId];
          }

          const nodes = { ...state.nodes };

          if (child.parentId) {
            const oldParent = nodes[child.parentId];
            if (oldParent) {
              nodes[oldParent.id] = {
                ...oldParent,
                childIds: oldParent.childIds.filter((id) => id !== child.id),
              };
            }
          }

          nodes[parent.id] = {
            ...parent,
            childIds: parent.childIds.includes(child.id)
              ? parent.childIds
              : [...parent.childIds, child.id],
          };
          nodes[child.id] = { ...child, parentId: parent.id };

          const rootIds =
            child.parentId === null
              ? state.rootIds.filter((id) => id !== child.id)
              : state.rootIds;

          connected = true;
          return { ...pushHistory(state), nodes, rootIds };
        });
        return connected;
      },
      disconnectNodes: (nodeAId, nodeBId) => {
        let disconnected = false;
        set((state) => {
          const a = state.nodes[nodeAId];
          const b = state.nodes[nodeBId];
          if (!a || !b || a.id === b.id) return state;

          const [parent, child] =
            a.id === b.parentId
              ? [a, b]
              : b.id === a.parentId
                ? [b, a]
                : [null, null];
          if (!parent || !child) return state;

          const nodes = {
            ...state.nodes,
            [parent.id]: {
              ...parent,
              childIds: parent.childIds.filter((id) => id !== child.id),
            },
            [child.id]: { ...child, parentId: null },
          };

          disconnected = true;
          return {
            ...pushHistory(state),
            nodes,
            rootIds: [...state.rootIds, child.id],
          };
        });
        return disconnected;
      },
      copySubtree: (id) =>
        set((state) => {
          const root = state.nodes[id];
          if (!root) return state;

          const collected: RoadmapNode[] = [];
          function collect(node: RoadmapNode) {
            collected.push(node);
            for (const childId of node.childIds) {
              const child = state.nodes[childId];
              if (child) collect(child);
            }
          }
          collect(root);

          return {
            clipboard: collected.map((node) => ({
              ...node,
              position: { ...node.position },
            })),
          };
        }),
      pasteClipboard: () =>
        set((state) => {
          const clip = state.clipboard;
          if (!clip || clip.length === 0) return state;

          const PASTE_OFFSET = 40;
          const idMap = new Map(
            clip.map((node) => [node.id, crypto.randomUUID()]),
          );
          const originalRootId = clip[0].id;

          const pastedNodes = clip.map((node): RoadmapNode => {
            const newId = idMap.get(node.id)!;
            const isRoot = node.id === originalRootId;
            return {
              ...node,
              id: newId,
              parentId: isRoot ? null : (idMap.get(node.parentId!) ?? null),
              childIds: node.childIds.map((childId) => idMap.get(childId)!),
              position: {
                x: node.position.x + PASTE_OFFSET,
                y: node.position.y + PASTE_OFFSET,
              },
            };
          });

          const nodes = { ...state.nodes };
          for (const node of pastedNodes) nodes[node.id] = node;

          const newRootId = idMap.get(originalRootId)!;
          return {
            ...pushHistory(state),
            nodes,
            rootIds: [...state.rootIds, newRootId],
          };
        }),
      alignAll: (nodeSizeScale) =>
        set((state) => {
          const ARRANGE_GAP = 40;
          const nodes = { ...state.nodes };

          // 각 노드가 물려받은 각도 구간(sector) 안에서만 자식을 부채꼴로 펼쳐서,
          // 형제 서브트리끼리 겹치지 않게 배치.
          function place(
            id: string,
            pos: Position,
            startAngle: number,
            endAngle: number,
          ) {
            const node = nodes[id];
            if (!node) return;
            nodes[id] = { ...node, position: pos };

            const children = node.childIds
              .map((childId) => nodes[childId])
              .filter((child): child is RoadmapNode => !!child);
            if (children.length === 0) return;

            const parentRadius =
              (SIZE_LEVEL_DIAMETER[node.sizeLevel] * nodeSizeScale) / 2;
            const childRadius =
              (SIZE_LEVEL_DIAMETER[children[0].sizeLevel] * nodeSizeScale) / 2;
            const orbit = parentRadius + childRadius + ARRANGE_GAP;

            const span = endAngle - startAngle;
            const step = span / children.length;

            children.forEach((child, i) => {
              const childStart = startAngle + step * i;
              const childEnd = childStart + step;
              const angle = (childStart + childEnd) / 2;
              place(
                child.id,
                {
                  x: pos.x + orbit * Math.cos(angle),
                  y: pos.y + orbit * Math.sin(angle),
                },
                childStart,
                childEnd,
              );
            });
          }

          for (const rootId of state.rootIds) {
            const node = state.nodes[rootId];
            if (node) place(rootId, node.position, -Math.PI, Math.PI);
          }

          return { ...pushHistory(state), nodes };
        }),
      checkpoint: () => set((state) => pushHistory(state)),
      undo: () =>
        set((state) => {
          if (state.past.length === 0) return state;
          const previous = state.past[state.past.length - 1];
          return {
            past: state.past.slice(0, -1),
            future: [
              ...state.future,
              { nodes: state.nodes, rootIds: state.rootIds },
            ],
            nodes: previous.nodes,
            rootIds: previous.rootIds,
          };
        }),
      redo: () =>
        set((state) => {
          if (state.future.length === 0) return state;
          const next = state.future[state.future.length - 1];
          return {
            future: state.future.slice(0, -1),
            past: [
              ...state.past,
              { nodes: state.nodes, rootIds: state.rootIds },
            ],
            nodes: next.nodes,
            rootIds: next.rootIds,
          };
        }),
    }),
    {
      name: 'ripple-roadmap',
      partialize: (state) => ({ nodes: state.nodes, rootIds: state.rootIds }),
    },
  ),
);
