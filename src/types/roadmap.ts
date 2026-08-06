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
   * 진행도 완료 여부.
   * - 리프 노드(childIds가 빈 노드, sizeLevel 무관): 사용자가 직접 토글하는 값.
   * - 자식이 있는 노드: 사용하지 않음(무시). 진행도는 getNodeProgress()로 계산.
   */
  completed: boolean;
}

/** 캔버스 전체 로드맵 상태. */
export interface RoadmapState {
  nodes: Record<string, RoadmapNode>;
  /** parentId가 없는 최상위 노드 id 목록. */
  rootIds: string[];
}
