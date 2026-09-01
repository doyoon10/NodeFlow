// 노드 기반 로드맵 - 핵심 데이터 타입

export type NodeShape =
  | 'circle'
  | 'pentagon'
  | 'square'
  | 'triangle'
  | 'star'
  | 'heart';

/**
 * 크기 단계 (1~3). 지름을 결정하는 동시에 계층(depth) 역할도 겸함.
 * 부모 노드의 sizeLevel은 항상 자식 노드보다 큼 (숫자가 클수록 큰 원).
 */
export type SizeLevel = 1 | 2 | 3;

/** 색 투명도 단계 (1~5). sizeLevel과는 완전히 독립된 속성. */
export type ColorLevel = 1 | 2 | 3 | 4 | 5;

export const SIZE_LEVEL_DIAMETER: Record<SizeLevel, number> = {
  1: 20,
  2: 35,
  3: 50,
};

/**
 * 정렬 모드에서 부모-자식 사이 허용 거리(두 반지름의 합) 위에 추가로 더해지는 여유 간격 —
 * sizeLevel과 무관하게 항상 이 값 그대로 쓴다. (예전엔 부모 sizeLevel이 클수록 이 값도 커지게
 * 했었는데, 같은 sizeLevel끼리인데도 어느 부모 밑이냐에 따라 간격이 달라 보여서 없앰.)
 */
const PARENT_CHILD_GAP_BASE = 40;

/**
 * 부모-자식 관계와 무관하게, 모든 노드 쌍이 서로 겹치지 않게 밀어낼 때(형제/사촌/드래그 중
 * 충돌 회피 등) 두 반지름의 합 위에 추가로 보장하는 최소 여백 — 0이면 반지름 합만큼만
 * 떨어지면 되므로(딱 닿는 정도까지는 허용) 실질적으로 "겹치지만 않으면 OK"가 된다.
 * Canvas.tsx의 드래그 중 겹침 회피(pushAwayOverlapping)와 정렬 모드 렌더링
 * (alignedPositions), roadmapStore.ts의 정렬 배치·겹침 해소(resolveOverlaps)가 모두 이
 * 값을 공통으로 쓴다.
 */
export const NODE_MIN_GAP = 0;

/** 궤도(부모 영역) 반지름 전체에 곱하는 배율 — 원 크기를 통째로 키우거나 줄일 때 씀. */
const ORBIT_RADIUS_SCALE = 1.5;

/**
 * 정렬 모드에서 부모를 중심으로 자식이 도는 궤도 반지름 — (부모 반지름 + 자식 반지름 +
 * 여유 간격(PARENT_CHILD_GAP_BASE, nodeSizeScale에 비례)) 전체에 ORBIT_RADIUS_SCALE을 곱한
 * 값. 이 값이 곧 "부모의 영역(테두리)" 반지름이기도 하다: 자식은 이 거리에 고정되어 각도로만
 * 돌고(반지름 방향 이동 없음), 그 부모의 자손이 아닌 다른 어떤 노드도 이 반지름 안으로는
 * 들어올 수 없다.
 */
export function getOrbitRadius(
  parentSizeLevel: SizeLevel,
  childSizeLevel: SizeLevel,
  nodeSizeScale: number,
): number {
  const parentRadius = (SIZE_LEVEL_DIAMETER[parentSizeLevel] * nodeSizeScale) / 2;
  const childRadius = (SIZE_LEVEL_DIAMETER[childSizeLevel] * nodeSizeScale) / 2;
  return (
    (parentRadius + childRadius + PARENT_CHILD_GAP_BASE * nodeSizeScale) *
    ORBIT_RADIUS_SCALE
  );
}

/**
 * 같은 부모를 공유하는 형제끼리(같은 궤도 원주 위) 허용하는 여유 간격 — 0이면 반지름 합만큼만
 * 떨어지면 되므로(딱 닿는 정도까지는 허용) 형제끼리도 "겹치지만 않으면 OK"가 된다.
 */
export const SIBLING_ARC_GAP = 0;

/**
 * 서로 조상-자손 관계가 아닌 두 노드 A, B 사이에 허용하는 최소 거리.
 * 기본은 "두 반지름 합 + flatGap"(flatGap 기본값은 NODE_MIN_GAP이지만, A와 B가 형제 사이라면
 * 호출하는 쪽에서 SIBLING_ARC_GAP을 넘긴다)이지만, A 또는 B가 자기 영역(territoryRadius, 자기
 * 자손이 아니면 못 들어오는 궤도 반지름)을 가지고 있으면 그 영역 반지름 + 상대 반지름이 더
 * 크게 나올 수 있다 — 그 경우 영역 침범을 막는 쪽이 우선한다. territoryRadius는 자식이 없는
 * 노드는 0(영역 없음)으로 넘기면 된다.
 */
export function getMinSeparation(
  radiusA: number,
  territoryRadiusA: number,
  radiusB: number,
  territoryRadiusB: number,
  flatGap: number = NODE_MIN_GAP,
): number {
  return Math.max(
    radiusA + radiusB + flatGap,
    territoryRadiusA > 0 ? territoryRadiusA + radiusB : 0,
    territoryRadiusB > 0 ? territoryRadiusB + radiusA : 0,
  );
}

/**
 * 겹침/최소 거리 검사를 "모든 쌍"이 아니라 격자(그리드)로 가까이 있는 쌍만 훑도록 걸러주는
 * broad-phase. 노드가 몇 개 안 될 때는 전체 쌍 검사(O(n²))도 문제없지만, 1000개 안팎으로
 * 늘어나면 그 방식은 쌍의 수가 n²으로 폭증해서(1000개면 약 50만 쌍) 정렬 배치나 드래그 중
 * 겹침 회피가 눈에 띄게 느려진다. cellSize보다 멀리 떨어진 쌍은 애초에 부딪힐 수 없으니(현재
 * 쓰이는 최소 거리 공식들의 최댓값보다 넉넉히 크게 잡으면 됨) 같은 칸 + 바로 인접한 칸에 있는
 * 쌍만 콜백으로 넘긴다 — 같은 쌍을 두 번 넘기지 않도록 "이 칸 안에서 나보다 뒤에 있는 것들" +
 * "절반의 인접 칸(오른쪽/아래/대각선 아래 방향)"만 본다.
 */
export function forEachNearbyPair<T>(
  items: readonly T[],
  getPosition: (item: T) => Position,
  cellSize: number,
  callback: (a: T, b: T) => void,
): void {
  if (items.length < 2) return;

  const size = Math.max(1, cellSize);
  const grid = new Map<string, T[]>();
  const cellXOf = new Map<T, number>();
  const cellYOf = new Map<T, number>();

  for (const item of items) {
    const p = getPosition(item);
    const cx = Math.floor(p.x / size);
    const cy = Math.floor(p.y / size);
    cellXOf.set(item, cx);
    cellYOf.set(item, cy);
    const key = `${cx},${cy}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(item);
    else grid.set(key, [item]);
  }

  // (0,0)은 "같은 칸"으로 별도 처리하니 제외 — 나머지 절반만으로 3x3 인접을 중복 없이 커버.
  const NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
  ];

  for (const item of items) {
    const cx = cellXOf.get(item)!;
    const cy = cellYOf.get(item)!;

    const sameCell = grid.get(`${cx},${cy}`)!;
    const selfIndex = sameCell.indexOf(item);
    for (let j = selfIndex + 1; j < sameCell.length; j++) {
      callback(item, sameCell[j]);
    }

    for (const [dx, dy] of NEIGHBOR_OFFSETS) {
      const neighbor = grid.get(`${cx + dx},${cy + dy}`);
      if (!neighbor) continue;
      for (const other of neighbor) callback(item, other);
    }
  }
}

/** colorLevel별로 fillColor를 반영하는 비율(나머지는 배경색). CSS opacity가 아니라 solid color 혼합 비율. */
export const COLOR_LEVEL_BLEND_RATIO: Record<ColorLevel, number> = {
  1: 0.4,
  2: 0.55,
  3: 0.7,
  4: 0.85,
  5: 1.0,
};

/** 캔버스 배경색 (다크 테마 고정값). 색 블렌딩 계산 시 기준색으로 사용. */
export const CANVAS_BACKGROUND_COLOR = '#212121';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * fillColor를 colorLevel 비율만큼 배경색과 미리 섞은 최종 solid color(hex)를 반환.
 * 알파 투명도가 아니라 실제 불투명 색을 반환하므로, 노드가 겹쳐도 뒤 노드가 비치지 않음.
 */
export function resolveNodeRenderColor(
  fillColor: string,
  colorLevel: ColorLevel,
  backgroundColor: string = CANVAS_BACKGROUND_COLOR,
): string {
  const ratio = COLOR_LEVEL_BLEND_RATIO[colorLevel];
  const fg = hexToRgb(fillColor);
  const bg = hexToRgb(backgroundColor);
  return rgbToHex({
    r: Math.round(fg.r * ratio + bg.r * (1 - ratio)),
    g: Math.round(fg.g * ratio + bg.g * (1 - ratio)),
    b: Math.round(fg.b * ratio + bg.b * (1 - ratio)),
  });
}

/**
 * 라벨을 표시하기 위한 최소 화면상 지름(px). 줌 레벨 적용 후 값 기준.
 * 100% 줌에서 2·3단계(35px/50px)는 보이고 1단계(20px)는 줌인해야 보이도록 설정.
 */
export const LABEL_MIN_RENDERED_DIAMETER = 24;

export interface Position {
  x: number;
  y: number;
}

export interface RoadmapNode {
  id: string;
  label: string;

  shape: NodeShape;
  sizeLevel: SizeLevel;
  colorLevel: ColorLevel;
  fillColor: string; // hex/rgb 베이스 색상, 실제 렌더링 시 resolveNodeRenderColor()로 colorLevel만큼 배경색과 섞어서 사용
  borderColor: string;

  position: Position;

  /** 계층 구조: 자신을 흡수하고 있는 상위 노드. 최상위 노드는 null. */
  parentId: string | null;
  /** 이 노드가 흡수하고 있는 하위 노드 id 목록 (직계 자식만). */
  childIds: string[];

  /** true면 하위 노드들이 이 노드 안으로 흡수되어 캔버스에서 숨겨진 상태(collapse). */
  collapsed: boolean;

  /**
   * true면 이 노드(와 그 하위 트리 전체)가 부모 노드 안으로 접혀 캔버스에서 숨겨진 상태 —
   * collapsed(자기 자식들을 숨김)와 달리 이 노드 자신이 부모에게 흡수되어 사라짐.
   * 부모의 다른 자식들에는 영향 없음(형제별로 개별 접기/펼치기).
   */
  folded?: boolean;

  /**
   * 진행도 완료 여부.
   * - 리프 노드(childIds가 빈 노드, sizeLevel 무관): 사용자가 직접 토글하는 값.
   * - 자식이 있는 노드: 사용하지 않음(무시). 진행도는 getNodeProgress()로 계산.
   */
  completed: boolean;

  /** 노드 편집 사이드바에서 작성하는 마크다운 문서 — 없으면(과거 데이터 등) 빈 문서로 취급. */
  content?: string;
}

/** 캔버스 전체 로드맵 상태. */
export interface RoadmapState {
  nodes: Record<string, RoadmapNode>;
  /** parentId가 없는 최상위 노드 id 목록. */
  rootIds: string[];
}
