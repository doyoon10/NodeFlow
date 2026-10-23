import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Position,
  RoadmapNode,
  RoadmapState,
  SizeLevel,
} from '../types/roadmap';
import {
  SIZE_LEVEL_DIAMETER,
  getOrbitRadius,
  getMinSeparation,
  SIBLING_ARC_GAP,
  forEachNearbyPair,
} from '../types/roadmap';
import { useSettingsStore, type NodeArrangement } from './settingsStore';
import { useViewportStore } from './viewportStore';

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

/**
 * 되돌리기/다시실행 한 단계에 저장하는 스냅샷. nodeArrangement도 같이 저장하는 이유는,
 * "정렬" 모드 전환(alignAll)이 노드 위치를 부채꼴로 재배치하는 동시에 배치 모드도 바꾸는
 * 하나의 사용자 동작이기 때문 — 위치만 되돌리고 모드는 그대로 'aligned'로 남으면, 되돌아간
 * (정렬 배치용으로 설계되지 않은) 자유 배치 좌표가 정렬 모드의 클램프/겹침-회피 로직을 타면서
 * 노드끼리 겹쳐 보이는 문제가 생긴다. 그래서 매 스냅샷에 그 시점의 배치 모드를 같이 남기고
 * undo/redo 때 settingsStore에도 같이 반영한다.
 */
interface RoadmapSnapshot {
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
  nodeArrangement: NodeArrangement;
}

/** 히스토리 스택 최대 길이 — 넘어가면 가장 오래된 항목부터 버림. */
const MAX_HISTORY = 50;

/** 사이드바에 나열되는 페이지 하나 — 노드 데이터는 여기 말고 따로 둔다(아래 PageData). */
export interface RoadmapPage {
  id: string;
  title: string;
  /** 사이드바 트리에서 이 페이지를 품고 있는 상위 페이지. 최상위 페이지는 null. */
  parentId: string | null;
}

interface PageData {
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
}

/** 페이지를 떠났다 돌아왔을 때 그대로 되살릴, 그 페이지만의 되돌리기 스택과 화면 위치. */
interface PageSession {
  past: RoadmapSnapshot[];
  future: RoadmapSnapshot[];
  zoom: number;
  panX: number;
  panY: number;
}

const FIRST_PAGE_ID = 'default';
const NEW_PAGE_TITLE = '새 페이지';

/** "새 페이지", "새 페이지 2", … 중 아직 안 쓰인 가장 앞 번호의 이름. */
function nextPageTitle(pages: RoadmapPage[]): string {
  const used = new Set(pages.map((page) => page.title));
  if (!used.has(NEW_PAGE_TITLE)) return NEW_PAGE_TITLE;
  let n = 2;
  while (used.has(`${NEW_PAGE_TITLE} ${n}`)) n++;
  return `${NEW_PAGE_TITLE} ${n}`;
}

/** rootId 페이지와 그 아래 하위 페이지 전부(몇 단계든)의 id. */
function collectPageSubtreeIds(pages: RoadmapPage[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const page of pages) {
      if (page.parentId && ids.has(page.parentId) && !ids.has(page.id)) {
        ids.add(page.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** 지금 열려 있는 페이지의 노드/히스토리/화면 위치를 보관함으로 옮겨 담는다(다른 페이지로 넘어가기 직전에). */
function stashActivePage(state: {
  activePageId: string;
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
  past: RoadmapSnapshot[];
  future: RoadmapSnapshot[];
  inactivePages: Record<string, PageData>;
  pageSessions: Record<string, PageSession>;
}): {
  inactivePages: Record<string, PageData>;
  pageSessions: Record<string, PageSession>;
} {
  const { zoom, panX, panY } = useViewportStore.getState();
  return {
    inactivePages: {
      ...state.inactivePages,
      [state.activePageId]: { nodes: state.nodes, rootIds: state.rootIds },
    },
    pageSessions: {
      ...state.pageSessions,
      [state.activePageId]: {
        past: state.past,
        future: state.future,
        zoom,
        panX,
        panY,
      },
    },
  };
}

/**
 * 보관함에 있던 페이지를 꺼내 열려 있는 페이지로 만든다 — 열려 있는 페이지는 nodes/rootIds가
 * 곧 원본이므로 보관함에서는 빼서, 같은 데이터가 두 군데 따로 놀지 않게 한다.
 */
function activatePage(
  id: string,
  inactivePages: Record<string, PageData>,
  pageSessions: Record<string, PageSession>,
) {
  const data = inactivePages[id] ?? { nodes: {}, rootIds: [] };
  const session = pageSessions[id];
  const restPages = { ...inactivePages };
  delete restPages[id];
  const restSessions = { ...pageSessions };
  delete restSessions[id];
  useViewportStore
    .getState()
    .setViewport(session?.zoom ?? 1, session?.panX ?? 0, session?.panY ?? 0);
  return {
    activePageId: id,
    nodes: data.nodes,
    rootIds: data.rootIds,
    past: session?.past ?? [],
    future: session?.future ?? [],
    inactivePages: restPages,
    pageSessions: restSessions,
  };
}

/** ancestorId가 nodeId의 조상(부모, 조부모, …)인지 — 자기 자신은 조상으로 치지 않는다. */
function isAncestorOf(
  ancestorId: string,
  nodeId: string,
  nodes: Record<string, RoadmapNode>,
): boolean {
  let current = nodes[nodeId];
  while (current?.parentId) {
    if (current.parentId === ancestorId) return true;
    current = nodes[current.parentId];
  }
  return false;
}

/**
 * "부모 범위 안으로(정확히 그 거리로) 당기기 ↔ 무관한 노드끼리 겹치거나 서로의 영역을
 * 침범하면 밀어내기"를 여러 번 번갈아 적용해 정렬 배치를 해소한다. nodes를 제자리에서
 * 수정한다. "정렬" 배치를 새로 계산할 때(alignAll)와, 지금 화면에 보이는 정렬 모양을 그대로
 * 자유 배치 좌표로 확정할 때(freezeAligned) 둘 다 이 로직을 재사용한다. 렌더링 중 겹침
 * 회피(Canvas.tsx의 alignedPositions)는 애니메이션 안정성 때문에 1패스로 제한되지만, 여기는
 * 버튼 클릭 시 한 번만 실행되는 동작이라 여러 번 반복해도 괜찮다.
 *
 * 정렬 모드의 구조: 부모 노드 바깥에 "궤도" 원이 있고, 그 부모의 자식들은 전부 그 원 테두리에
 * 고정된다(부모로부터의 거리는 항상 정확히 궤도 반지름 — 각도로만 움직임). 그리고 그 궤도
 * 원이 감싸는 영역(부모의 "영역")에는 그 부모의 자손이 아닌 다른 어떤 노드도 들어올 수 없다.
 */
function resolveOverlaps(
  nodes: Record<string, RoadmapNode>,
  rootIds: string[],
  nodeSizeScale: number,
): void {
  const bfsOrder: string[] = [];
  const seen = new Set<string>();
  const queue = [...rootIds];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = nodes[id];
    if (!n) continue;
    bfsOrder.push(id);
    queue.push(...n.childIds);
  }

  function radiusOf(id: string): number {
    return (SIZE_LEVEL_DIAMETER[nodes[id].sizeLevel] * nodeSizeScale) / 2;
  }

  /** 자식이 없으면 궤도 없음 = 0. 형제는 첫째 자식의 sizeLevel을 대표값으로 공유. */
  function orbitRadiusOf(id: string): number {
    const node = nodes[id];
    if (node.childIds.length === 0) return 0;
    const firstChild = nodes[node.childIds[0]];
    if (!firstChild) return 0;
    return getOrbitRadius(node.sizeLevel, firstChild.sizeLevel, nodeSizeScale);
  }

  /**
   * "자손이 아니면 이 노드의 영역 안으로 못 들어온다"는 규칙은 다시 꺼서 항상 0(영역 없음)을
   * 반환한다. 자식이 부모로부터 정확히 궤도 반지름에 고정되는 동작(clampPass, orbitRadiusOf)은
   * 이 함수와 별개라 그대로 유지된다.
   */
  function territoryRadiusOf(_id: string): number {
    return 0;
  }

  /** 모든 자식을 부모 궤도 반지름에 정확히 고정(각도는 유지한 채 반지름만 스냅). */
  function clampPass(): void {
    for (const id of bfsOrder) {
      const node = nodes[id];
      if (!node.parentId) continue;
      const parent = nodes[node.parentId];
      if (!parent) continue;

      const orbit = orbitRadiusOf(parent.id);

      const dx = node.position.x - parent.position.x;
      const dy = node.position.y - parent.position.y;
      const dist = Math.hypot(dx, dy);

      const scale = dist < 0.001 ? 0 : orbit / dist;
      nodes[id] = {
        ...node,
        position:
          dist < 0.001
            ? { x: parent.position.x + orbit, y: parent.position.y }
            : {
                x: parent.position.x + dx * scale,
                y: parent.position.y + dy * scale,
              },
      };
    }
  }

  // 겹침 검사를 O(n²) 전체 쌍 대신 격자로 가까운 쌍만 보게 걸러서(forEachNearbyPair), 노드
  // 수가 1000개 안팎으로 늘어나도 정렬 배치가 느려지지 않게 한다. 지금 쓰이는 최소 거리
  // 공식들의 최댓값보다 넉넉히 크게 잡아야 실제로 겹칠 수 있는 쌍을 놓치지 않는다.
  const COLLISION_CELL_SIZE = 400;

  /**
   * 조상-자손 관계가 아닌 노드 쌍끼리만, 서로 겹치거나 영역을 침범하면 밀어낸다 —
   * 부모-자식 사이는 clampPass가 이미 정확한 궤도 거리로 고정하므로 여기서 손대면 안 된다.
   */
  function pushUntilStable(): boolean {
    let movedAny = false;
    for (let iteration = 0; iteration < 40; iteration++) {
      let moved = false;
      forEachNearbyPair(
        bfsOrder,
        (id) => nodes[id].position,
        COLLISION_CELL_SIZE,
        (idA, idB) => {
          if (isAncestorOf(idA, idB, nodes) || isAncestorOf(idB, idA, nodes)) return;

          const a = nodes[idA];
          const b = nodes[idB];
          const minDist = getMinSeparation(
            radiusOf(idA),
            territoryRadiusOf(idA),
            radiusOf(idB),
            territoryRadiusOf(idB),
            a.parentId && a.parentId === b.parentId ? SIBLING_ARC_GAP : undefined,
          );
          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist >= minDist) return;

          moved = true;
          movedAny = true;
          const ux = dist < 0.001 ? 1 : dx / dist;
          const uy = dist < 0.001 ? 0 : dy / dist;
          const push = (minDist - dist) / 2;
          nodes[idA] = {
            ...a,
            position: { x: a.position.x - ux * push, y: a.position.y - uy * push },
          };
          nodes[idB] = {
            ...b,
            position: { x: b.position.x + ux * push, y: b.position.y + uy * push },
          };
        },
      );
      if (!moved) break;
    }
    return movedAny;
  }

  // 클램프(부모 궤도에 고정) ↔ 밀어내기(겹치거나 영역 침범하면 벌리기)를 매 스텝 번갈아 하면,
  // 서로가 서로를 계속 무효화시켜(밀어내면 궤도를 벗어나 다시 당겨지고, 당기면 다시 겹쳐서
  // 또 밀어내는 식) 진동하며 잘 수렴하지 않는다. 그래서 "밀어내기는 안정될 때까지 충분히
  // 반복 → 그 다음에 클램프 한 번"을 큰 사이클로 여러 번 도는 구조로 바꿔서, 밀어내기가 매번
  // 정착할 시간을 충분히 준 뒤에만 클램프가 개입하게 한다.
  for (let cycle = 0; cycle < 8; cycle++) {
    clampPass();
    const moved = pushUntilStable();
    if (!moved) break;
  }
}

/** 실제 변경이 일어나기 직전 상태를 히스토리에 쌓고 future(다시실행)는 비움. */
function pushHistory(state: {
  nodes: Record<string, RoadmapNode>;
  rootIds: string[];
  past: RoadmapSnapshot[];
}): { past: RoadmapSnapshot[]; future: RoadmapSnapshot[] } {
  const snapshot: RoadmapSnapshot = {
    nodes: state.nodes,
    rootIds: state.rootIds,
    nodeArrangement: useSettingsStore.getState().nodeArrangement,
  };
  return { past: [...state.past, snapshot].slice(-MAX_HISTORY), future: [] };
}

interface RoadmapStore extends RoadmapState {
  /**
   * 사이드바에 보이는 전체 페이지 목록(같은 상위 페이지를 가진 것끼리는 이 배열 순서대로 나열).
   * nodes/rootIds는 항상 이 중 activePageId 페이지의 데이터다.
   */
  pages: RoadmapPage[];
  /** 타이틀바에 탭으로 열려 있는 페이지 id(탭 순서). activePageId는 항상 이 안에 있다. */
  openPageIds: string[];
  activePageId: string;
  /** 지금 열려 있지 않은 페이지들의 노드 데이터. */
  inactivePages: Record<string, PageData>;
  /** 열려 있지 않은 페이지들의 되돌리기 스택/화면 위치 — 새로고침하면 사라져도 되는 값이라 저장하지 않음. */
  pageSessions: Record<string, PageSession>;
  /** 빈 페이지를 (parentId가 있으면 그 페이지의 하위 페이지로) 추가하고 바로 새 탭으로 엶. */
  addPage: (parentId?: string | null) => void;
  /** 페이지를 화면에 띄움 — 탭으로 안 열려 있었으면 탭도 새로 추가. */
  openPage: (id: string) => void;
  /** 탭 이름 변경 — 앞뒤 공백은 떼고, 비어 있으면 원래 이름을 그대로 둠. */
  renamePage: (id: string, title: string) => void;
  /** 탭만 닫음 — 페이지와 그 내용은 사이드바에 그대로 남는다. 마지막 남은 탭은 닫지 않음. */
  closeTab: (id: string) => void;
  /**
   * 페이지와 그 하위 페이지 전부를 내용째로 삭제 — 되돌릴 수 없다. 남는 페이지가 하나도 없게
   * 되면 빈 페이지를 하나 새로 만들어 둔다.
   */
  deletePage: (id: string) => void;
  /** 노드를 옮기면 하위 트리 전체가 부모와 완전히 고정된 대형으로(dx, dy 그대로) 같이 이동. */
  moveNode: (id: string, x: number, y: number) => void;
  toggleCollapsed: (id: string) => void;
  /**
   * 자식이 있는 노드 전부를 한 번에 접거나(true) 펼침(false). history: false를 주면 히스토리를
   * 쌓지 않음 — "모두 접기" 애니메이션처럼 시작할 때 이미 checkpoint()를 찍어둔 경우에 씀.
   */
  setAllCollapsed: (collapsed: boolean, options?: { history?: boolean }) => void;
  /**
   * 히스토리를 쌓지 않고 노드 하나의 collapsed만 바꿈 — "모두 펼치기"처럼 여러 노드를
   * 순차 애니메이션으로 이어붙일 때, 단계마다 되돌리기 스택이 쌓이지 않게 하기 위해 씀.
   * 호출하는 쪽이 시작 전에 checkpoint()를 한 번 찍어야 함.
   */
  setNodeCollapsed: (id: string, collapsed: boolean) => void;
  /**
   * 개별 접기: 이 노드(와 하위 트리 전체)를 부모 안으로 접어 숨김. 부모의 다른 자식(형제)에는
   * 영향 없음 — collapsed(자기 자식들을 숨김)와 달리 이 노드 자신이 사라짐. 루트 노드는 부모가
   * 없으므로 대상이 될 수 없음.
   */
  foldNode: (id: string) => void;
  /** foldNode로 접힌 노드를 다시 펼침. */
  unfoldNode: (id: string) => void;
  /**
   * 히스토리를 쌓지 않고 노드 하나의 folded만 바꿈 — 중첩된 개별 접기를 한 번에 이어서 펼칠 때
   * 단계마다 되돌리기 스택이 쌓이지 않게 하기 위해 씀. 호출하는 쪽이 시작 전에 checkpoint()를
   * 한 번 찍어야 함.
   */
  setNodeFolded: (id: string, folded: boolean) => void;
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
  /**
   * 노드 편집 사이드바에서 문서(마크다운) 내용을 수정 — 히스토리를 쌓지 않으므로(타이핑마다
   * 대응) 호출하는 쪽이 편집 세션 시작 시 checkpoint()를 한 번 찍어야 함.
   */
  setNodeContent: (id: string, content: string) => void;
  /**
   * 항상 독립된 새 루트 노드를 추가. 새로 만들어진 노드의 id를 반환.
   * position을 넘기면 그 좌표(보통 현재 화면 중앙의 월드 좌표)에 만들고, 안 넘기면
   * 기존 루트들 평균 위치 주변에 각도를 틀어가며 배치하는 예전 방식으로 대체한다.
   */
  addNode: (sizeLevel: SizeLevel, position?: Position) => string;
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
  /** "정렬"에서 "자유"로 전환할 때, 화면에 보이던 정렬 모양을 그대로 저장 좌표로 확정. */
  freezeAligned: (nodeSizeScale: number) => void;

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
    (set, get) => ({
      nodes: createSeedNodes(),
      rootIds: ['root'],
      clipboard: null,
      past: [],
      future: [],
      pages: [{ id: FIRST_PAGE_ID, title: '개발 로드맵', parentId: null }],
      openPageIds: [FIRST_PAGE_ID],
      activePageId: FIRST_PAGE_ID,
      inactivePages: {},
      pageSessions: {},
      addPage: (parentId = null) => {
        const state = get();
        const id = crypto.randomUUID();
        const parentExists = state.pages.some((page) => page.id === parentId);
        set({
          ...stashActivePage(state),
          pages: [
            ...state.pages,
            {
              id,
              title: nextPageTitle(state.pages),
              parentId: parentExists ? parentId : null,
            },
          ],
          openPageIds: [...state.openPageIds, id],
          activePageId: id,
          nodes: {},
          rootIds: [],
          past: [],
          future: [],
        });
        useViewportStore.getState().setViewport(1, 0, 0);
      },
      openPage: (id) => {
        const state = get();
        if (id === state.activePageId) return;
        if (!state.pages.some((page) => page.id === id)) return;
        const stashed = stashActivePage(state);
        set({
          openPageIds: state.openPageIds.includes(id)
            ? state.openPageIds
            : [...state.openPageIds, id],
          ...activatePage(id, stashed.inactivePages, stashed.pageSessions),
        });
      },
      renamePage: (id, title) =>
        set((state) => {
          const trimmed = title.trim();
          if (!trimmed) return state;
          return {
            pages: state.pages.map((page) =>
              page.id === id ? { ...page, title: trimmed } : page,
            ),
          };
        }),
      closeTab: (id) => {
        const state = get();
        const index = state.openPageIds.indexOf(id);
        if (index === -1 || state.openPageIds.length <= 1) return;
        const openPageIds = state.openPageIds.filter((openId) => openId !== id);
        if (id !== state.activePageId) {
          set({ openPageIds });
          return;
        }
        // 보고 있던 탭을 닫으면 그 자리로 당겨진 오른쪽 탭(맨 끝이었으면 왼쪽 탭)으로 넘어감.
        // 페이지 자체는 남으므로, 내용을 보관함으로 옮겨 담은 뒤에 넘어간다.
        const stashed = stashActivePage(state);
        const nextId = openPageIds[index] ?? openPageIds[index - 1];
        set({
          openPageIds,
          ...activatePage(nextId, stashed.inactivePages, stashed.pageSessions),
        });
      },
      deletePage: (id) => {
        const state = get();
        if (!state.pages.some((page) => page.id === id)) return;
        const removed = collectPageSubtreeIds(state.pages, id);
        let pages = state.pages.filter((page) => !removed.has(page.id));
        let openPageIds = state.openPageIds.filter((openId) => !removed.has(openId));
        const inactivePages = { ...state.inactivePages };
        const pageSessions = { ...state.pageSessions };
        for (const removedId of removed) {
          delete inactivePages[removedId];
          delete pageSessions[removedId];
        }
        if (!removed.has(state.activePageId)) {
          set({ pages, openPageIds, inactivePages, pageSessions });
          return;
        }

        // 보고 있던 페이지가 지워졌으면 다른 페이지로 넘어가야 한다 — 닫힌 탭 바로 오른쪽에
        // 열려 있던 탭, 없으면 왼쪽 탭, 열린 탭이 하나도 안 남았으면 남은 페이지 중 맨 앞.
        const activeIndex = state.openPageIds.indexOf(state.activePageId);
        const survives = (openId: string) => !removed.has(openId);
        let nextId =
          state.openPageIds.slice(activeIndex + 1).find(survives) ??
          state.openPageIds.slice(0, activeIndex).reverse().find(survives) ??
          pages[0]?.id;
        if (!nextId) {
          nextId = crypto.randomUUID();
          pages = [{ id: nextId, title: NEW_PAGE_TITLE, parentId: null }];
        }
        if (!openPageIds.includes(nextId)) openPageIds = [...openPageIds, nextId];
        set({
          pages,
          openPageIds,
          ...activatePage(nextId, inactivePages, pageSessions),
        });
      },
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
      setAllCollapsed: (collapsed, options) =>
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
          if (options?.history === false) return { nodes };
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
      foldNode: (id) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || !node.parentId || node.folded) return state;
          return {
            ...pushHistory(state),
            nodes: { ...state.nodes, [id]: { ...node, folded: true } },
          };
        }),
      unfoldNode: (id) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || !node.folded) return state;
          return {
            ...pushHistory(state),
            nodes: { ...state.nodes, [id]: { ...node, folded: false } },
          };
        }),
      setNodeFolded: (id, folded) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node || node.folded === folded) return state;
          return {
            nodes: { ...state.nodes, [id]: { ...node, folded } },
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
      // 문서 텍스트도 색상 피커와 같은 이유로(타이핑마다 히스토리가 쌓이면 안 됨) 히스토리를
      // 안 쌓음 — 사이드바를 여는 쪽에서 편집 세션 시작 시 checkpoint()를 찍는다.
      setNodeContent: (id, content) =>
        set((state) => {
          const node = state.nodes[id];
          if (!node) return state;
          return {
            nodes: { ...state.nodes, [id]: { ...node, content } },
          };
        }),
      addNode: (sizeLevel, position) => {
        const id = crypto.randomUUID();
        set((state) => {
          // position이 안 넘어오면(예: 뷰포트 정보가 없는 호출) 기존 루트들 평균 위치 주변에,
          // 루트 개수만큼 각도를 틀어가며 겹치지 않게 배치하던 예전 방식으로 대체.
          let resolvedPosition = position;
          if (!resolvedPosition) {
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
            resolvedPosition = {
              x: base.x + Math.cos(angle) * radius,
              y: base.y + Math.sin(angle) * radius,
            };
          }

          const style = NEW_NODE_STYLE[sizeLevel];
          const newNode: RoadmapNode = {
            id,
            label: '새 노드',
            shape: 'circle',
            sizeLevel,
            colorLevel: style.colorLevel,
            fillColor: style.fillColor,
            borderColor: style.borderColor,
            position: resolvedPosition,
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

            const orbit = getOrbitRadius(
              node.sizeLevel,
              children[0].sizeLevel,
              nodeSizeScale,
            );
            const span = endAngle - startAngle;

            // 부모가 물려준 구간을 억지로 다 채우지 않고, 형제마다 실제로 필요한 각도
            // 폭(자기 지름 + SIBLING_ARC_GAP만큼의 원주 여유)만 차지하도록 촘촘하게 모아서
            // 구간 중앙에 배치 — 형제가 많아서 이 촘촘한 폭이 물려받은 구간보다 커지면
            // (사촌 구간을 침범하게 되므로) 예전처럼 구간을 균등하게 나누는 방식으로 돌아간다.
            const gapAngle = orbit > 0 ? SIBLING_ARC_GAP / orbit : 0;
            const widths = children.map((child) => {
              const childRadius =
                (SIZE_LEVEL_DIAMETER[child.sizeLevel] * nodeSizeScale) / 2;
              return orbit > 0 ? (childRadius * 2) / orbit : 0;
            });
            const tightWidth =
              widths.reduce((sum, w) => sum + w, 0) + gapAngle * (children.length - 1);

            if (tightWidth < span) {
              let angle = (startAngle + endAngle) / 2 - tightWidth / 2;
              children.forEach((child, i) => {
                const childStart = angle;
                angle += widths[i];
                const childEnd = angle;
                const childAngle = (childStart + childEnd) / 2;
                place(
                  child.id,
                  {
                    x: pos.x + orbit * Math.cos(childAngle),
                    y: pos.y + orbit * Math.sin(childAngle),
                  },
                  childStart,
                  childEnd,
                );
                angle += gapAngle;
              });
            } else {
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
          }

          for (const rootId of state.rootIds) {
            const node = state.nodes[rootId];
            if (node) place(rootId, node.position, -Math.PI, Math.PI);
          }

          // place()는 각 부모 기준 형제끼리만 부채꼴 각도를 나눠 겹치지 않게 하므로, 서로 다른
          // 부모 아래 있는 "사촌" 노드끼리는(인접한 가지가 촘촘하거나 깊이가 다르면) 여전히
          // 겹칠 수 있다. 그래서 전체 노드 쌍을 대상으로 겹침 해소를 한 번 더 적용해 수렴시킨다.
          resolveOverlaps(nodes, state.rootIds, nodeSizeScale);

          return { ...pushHistory(state), nodes };
        }),
      // "정렬" 모드에서 화면에 보이던 모양(부모 범위 클램프 + 겹침 회피가 적용된 표시 좌표)을
      // 그대로 자유 배치의 실제 저장 좌표로 확정한다 — 이걸 안 하고 모드 플래그만 바꾸면, 정렬
      // 모드에서 화면에만 반영되고 store에는 반영 안 된 클램프/밀어내기 차이만큼 자유 모드로
      // 전환하는 순간 배치가 눈에 띄게 흐트러져 보인다.
      freezeAligned: (nodeSizeScale) =>
        set((state) => {
          const nodes = { ...state.nodes };
          resolveOverlaps(nodes, state.rootIds, nodeSizeScale);
          return { ...pushHistory(state), nodes };
        }),
      checkpoint: () => set((state) => pushHistory(state)),
      undo: () =>
        set((state) => {
          if (state.past.length === 0) return state;
          const previous = state.past[state.past.length - 1];
          const currentArrangement = useSettingsStore.getState().nodeArrangement;
          useSettingsStore.getState().setNodeArrangement(previous.nodeArrangement);
          return {
            past: state.past.slice(0, -1),
            future: [
              ...state.future,
              {
                nodes: state.nodes,
                rootIds: state.rootIds,
                nodeArrangement: currentArrangement,
              },
            ],
            nodes: previous.nodes,
            rootIds: previous.rootIds,
          };
        }),
      redo: () =>
        set((state) => {
          if (state.future.length === 0) return state;
          const next = state.future[state.future.length - 1];
          const currentArrangement = useSettingsStore.getState().nodeArrangement;
          useSettingsStore.getState().setNodeArrangement(next.nodeArrangement);
          return {
            future: state.future.slice(0, -1),
            past: [
              ...state.past,
              {
                nodes: state.nodes,
                rootIds: state.rootIds,
                nodeArrangement: currentArrangement,
              },
            ],
            nodes: next.nodes,
            rootIds: next.rootIds,
          };
        }),
    }),
    {
      name: 'ripple-roadmap',
      partialize: (state) => ({
        nodes: state.nodes,
        rootIds: state.rootIds,
        pages: state.pages,
        openPageIds: state.openPageIds,
        activePageId: state.activePageId,
        inactivePages: state.inactivePages,
      }),
      // 예전에 저장된 데이터에는 parentId(하위 페이지)와 openPageIds(탭 목록)가 없다 — 그때는
      // 페이지가 전부 최상위였고 전부 탭으로 열려 있었으므로, 그 모양 그대로 채워서 불러온다.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<RoadmapStore>;
        const merged = { ...current, ...saved };
        const pageIds = new Set(merged.pages.map((page) => page.id));
        const pages = merged.pages.map((page) => ({
          ...page,
          parentId:
            page.parentId && pageIds.has(page.parentId) ? page.parentId : null,
        }));
        const openPageIds = (saved.openPageIds ?? pages.map((page) => page.id)).filter(
          (id) => pageIds.has(id),
        );
        if (!openPageIds.includes(merged.activePageId))
          openPageIds.push(merged.activePageId);
        return { ...merged, pages, openPageIds };
      },
    },
  ),
);
