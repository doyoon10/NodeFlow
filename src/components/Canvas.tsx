import { useEffect, useMemo, useRef, useState } from 'react';
import { useRoadmapStore } from '../store/roadmapStore';
import { useViewportStore } from '../store/viewportStore';
import { useSettingsStore } from '../store/settingsStore';
import { RoadmapNodeShape } from './RoadmapNodeShape';
import { NodeContextMenu } from './NodeContextMenu';
import { NodeEditPanel } from './NodeEditPanel';
import type { Position, RoadmapNode, SizeLevel } from '../types/roadmap';
import {
  SIZE_LEVEL_DIAMETER,
  LABEL_MIN_RENDERED_DIAMETER,
  resolveNodeRenderColor,
} from '../types/roadmap';
import { getNodeProgress } from '../types/progress';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 8;
/** 이 값(화면 px)보다 적게 움직이면 드래그가 아니라 클릭(흡수/확장 토글)으로 간주. */
const CLICK_DRAG_THRESHOLD = 4;
/** 자석 연결이 반응하기 시작하는 여유 거리(월드 단위). 두 노드 반지름 합에 더해짐. */
const MAGNET_PADDING = 18;
/** 진행도 게이지 채움 색 & 완료된 노드 색. 4270A4를 기준으로 sizeLevel이 클수록 밝게. */
const PROGRESS_ACCENT_COLOR: Record<SizeLevel, string> = {
  1: '#4270A4',
  2: '#7B9BBF',
  3: '#B3C6DB',
};

/** 조상 중 하나라도 collapsed면 이 노드는 흡수되어 숨겨진 상태. */
function isNodeVisible(
  node: RoadmapNode,
  nodes: Record<string, RoadmapNode>,
): boolean {
  let current = node;
  while (current.parentId) {
    const parent = nodes[current.parentId];
    if (!parent) return true;
    if (parent.collapsed) return false;
    current = parent;
  }
  return true;
}

/** 이 노드가 속한 트리 전체(조상 전부 + 자손 전부)의 id를 모음 — 완전히 별개인(연결 안 된) 다른 트리는 포함 안 됨. */
function collectConnectedComponent(
  nodeId: string,
  nodes: Record<string, RoadmapNode>,
): Set<string> {
  const visited = new Set<string>();
  function visit(id: string) {
    if (visited.has(id)) return;
    visited.add(id);
    const node = nodes[id];
    if (!node) return;
    if (node.parentId) visit(node.parentId);
    for (const childId of node.childIds) visit(childId);
  }
  visit(nodeId);
  return visited;
}

function countDescendants(
  node: RoadmapNode,
  nodes: Record<string, RoadmapNode>,
): number {
  let count = 0;
  for (const childId of node.childIds) {
    const child = nodes[childId];
    if (!child) continue;
    count += 1 + countDescendants(child, nodes);
  }
  return count;
}

/** 자식(depth 1)부터 손자(depth 2)까지, 서브트리 전체의 id와 각자의 깊이를 함께 모음. */
function collectDescendantsWithDepth(
  node: RoadmapNode,
  nodes: Record<string, RoadmapNode>,
): { ids: Set<string>; depths: Map<string, number>; maxDepth: number } {
  const ids = new Set<string>();
  const depths = new Map<string, number>();
  let maxDepth = 0;

  function walk(current: RoadmapNode, depth: number) {
    for (const childId of current.childIds) {
      const child = nodes[childId];
      if (!child) continue;
      ids.add(child.id);
      depths.set(child.id, depth);
      if (depth > maxDepth) maxDepth = depth;
      // child 자신이 이미 접혀 있으면 그 자손들은 이미 흡수되어 안 보이는 상태이므로,
      // 굳이 여기서 더 내려가 함께 애니메이션시키지 않는다 — child 하나만 움직이면 됨.
      if (child.collapsed) continue;
      walk(child, depth + 1);
    }
  }
  walk(node, 1);

  return { ids, depths, maxDepth };
}

/** 라벨 편집 인풋에 실제로 적용되는 폰트 — App.css의 --font-ui와 맞춤. */
const LABEL_EDIT_FONT_FAMILY =
  "'Pretendard', system-ui, 'Segoe UI', Roboto, sans-serif";

/** 캔버스 2D 컨텍스트로 텍스트 렌더 폭을 재서, 인풋이 내용에 딱 맞게(hug) 늘어나게 함. */
function measureTextWidth(
  canvas: HTMLCanvasElement,
  text: string,
  fontSize: number,
): number {
  const ctx = canvas.getContext('2d');
  if (!ctx) return 80;
  ctx.font = `${fontSize}px ${LABEL_EDIT_FONT_FAMILY}`;
  return ctx.measureText(text).width;
}

const GOO_FILTER_ID = 'roadmap-goo';
const GRID_DOT_PATTERN_ID = 'roadmap-grid-dots';
/** 배경 점 그리드 한 칸의 월드 좌표계 크기(px). */
const GRID_SIZE = 24;
/**
 * 확장 애니메이션 길이(ms), 그리고 흡수(collapsing) 시 깊이 레벨 하나가 순차적으로 접히는 데
 * 걸리는 시간(ms). 흡수는 깊이 레벨별로 시간차를 두고 순차적으로 진행되므로(depthLocalRaw 참고),
 * 전체 흡수 애니메이션 길이는 이 값에 깊이 레벨 수(maxDepth)를 곱한 만큼 늘어난다 — 레벨이 많을수록
 * 전체는 길어지되, 레벨 하나하나의 체감 속도는 항상 일정하게 유지된다.
 */
const MERGE_ANIMATION_MS = 260;
/** 노드 연결 성공 시 뜨는 작은 임펙트 애니메이션 길이(ms). */
const CONNECT_IMPACT_MS = 280;
/** 흡수 중 이 진행도를 넘는 순간 자식이 부모 표면에 닿은 것으로 보고 패임 이펙트를 발동. */
const ABSORB_TRIGGER_PROGRESS = 0.68;
/** 패임의 각도 폭(라디안) — 이 폭을 벗어나면 거의 안 눌림(가우시안 falloff). */
const DENT_ANGLE_WIDTH = 0.55;
/** 패임 최대 깊이 = 반지름의 이 비율. */
const DENT_DEPTH_RATIO = 0.08;
/** 확장 시 연결선은 이 진행도를 넘어서야 나타나기 시작 — 노드가 먼저 자리 잡은 뒤에 선이 생기게. */
const EDGE_REVEAL_START = 0.75;
/**
 * goo 필터(블러+threshold)는 원을 실제 반지름보다 작게, 흐릿하게 뭉개서 렌더링한다. 알파 경계
 * 기준으로는 1.05배 보정이면 픽셀상 정확히 들어맞았는데, 그래도 흐려진 가장자리 때문에 "덜 꽉 찬"
 * 느낌이 남아 3단계(가장 큰) 노드가 애니메이션 내내(접힐 때·펼쳐질 때 둘 다) 작아 보인다는 피드백이
 * 있었다. 그래서 여유 있게 더 키우고(1.12) 블러도 살짝 줄여서(9→7) 가장자리가 더 또렷하게 보이도록 함.
 */
const GOO_SIZE_COMPENSATION = 1.12;

interface MergeTransition {
  parentId: string;
  direction: 'collapsing' | 'expanding';
  progress: number;
  descendantIds: Set<string>;
  /** 각 자손 id → 부모 기준 깊이(직속 자식=1, 손자=2, ...). 깊이별 캐스케이드 타이밍 계산에 사용. */
  descendantDepths: Map<string, number>;
  maxDepth: number;
}

interface ConnectImpact {
  x: number;
  y: number;
  baseRadius: number;
  progress: number;
}

/** 자식 하나가 닿은 각도 쪽 부모 표면이 움푹 들어갔다 차오르는 패임. */
interface AbsorbDent {
  childId: string;
  angle: number;
  born: number;
  dur: number;
}

interface AbsorbImpact {
  parentId: string;
  dents: AbsorbDent[];
  now: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * 흡수(collapsing) 중 depth 레벨별로 전체 구간을 겹치지 않게 나눠서, 가장 깊은(하위) 레벨이
 * 먼저 통째로 움직여 끝나고, 그다음 레벨이 그제서야 시작하는 식으로 시간차를 둔다 —
 * "최상위 노드를 누르면 최하위 노드부터 순차적으로 접힌다"는 요청 그대로.
 * maxDepth=1(자식만 있는 경우)이면 구간이 하나뿐이라 기존과 동일하게 즉시 움직인다.
 */
function depthLocalRaw(
  progress: number,
  depth: number,
  maxDepth: number,
): number {
  const numLevels = Math.max(1, maxDepth);
  const levelIndex = numLevels - depth; // 0 = 가장 깊음(가장 먼저), numLevels-1 = 가장 얕음(가장 나중)
  const windowSize = 1 / numLevels;
  const levelStart = levelIndex * windowSize;
  return Math.min(1, Math.max(0, (progress - levelStart) / windowSize));
}

/** 이 노드가 지금 얼마나 부모 쪽으로 합쳐졌는지(0=원래 자리, 1=부모와 완전히 겹침). */
function computeMergedAmount(
  node: RoadmapNode,
  transition: MergeTransition,
): number {
  const depth = transition.descendantDepths.get(node.id) ?? 1;
  const localRaw =
    transition.direction === 'collapsing'
      ? depthLocalRaw(transition.progress, depth, transition.maxDepth)
      : transition.progress;
  const eased = easeInOutCubic(localRaw);
  return transition.direction === 'collapsing' ? eased : 1 - eased;
}

/** 수면에 부딪힌 직후 확 퍼졌다가 잦아드는 느낌. */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** 특정 각도(angleAt)에서 이 패임이 얼마나 파고드는지 — 0(평평)→최대(가장 움푹)→0(평평)를 sin으로, 각도 방향은 가우시안 falloff로. */
function dentDepthAt(
  dent: AbsorbDent,
  angleAt: number,
  radius: number,
  now: number,
): number {
  const age = (now - dent.born) / dent.dur;
  if (age < 0 || age >= 1) return 0;
  const intensity = Math.sin(Math.PI * age);
  const diff = angleDiff(angleAt, dent.angle);
  const falloff = Math.exp(
    -(diff * diff) / (2 * DENT_ANGLE_WIDTH * DENT_ANGLE_WIDTH),
  );
  return radius * DENT_DEPTH_RATIO * intensity * falloff;
}

/**
 * 원을 각도별로 샘플링해서, 패임이 있는 각도만 반지름을 눌러 실제로 그 부분이 움푹 들어간
 * 모양의 path를 만듦(오버레이로 가리는 게 아니라 진짜 외곽선 변형). 패임 여러 개가 겹치면
 * 더하지 않고 더 깊은 쪽을 취함 — 안 그러면 겹치는 지점이 중심까지 짜부라져 뾰족해짐.
 */
function buildDentedCirclePath(
  cx: number,
  cy: number,
  radius: number,
  dents: AbsorbDent[],
  now: number,
): string {
  const steps = 48;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    let maxDepth = 0;
    for (const dent of dents) {
      const depth = dentDepthAt(dent, theta, radius, now);
      if (depth > maxDepth) maxDepth = depth;
    }
    const rr = radius - maxDepth;
    pts.push(
      `${(cx + Math.cos(theta) * rr).toFixed(2)} ${(cy + Math.sin(theta) * rr).toFixed(2)}`,
    );
  }
  return `M ${pts.join(' L ')} Z`;
}

/**
 * 진행도 게이지의 물결 채움 경로.
 * baseline(y=0)을 기준으로 sine 파형을 그리고, 그 아래를 전부 채워 하나의 닫힌 도형으로 만든다.
 * 가로 폭은 실제 필요한 너비보다 넓게(파장 하나만큼 좌우 여유) 잡아서, 이 path를
 * translateX로 무한 반복 스크롤시켜도 빈 구간이 드러나지 않도록 한다.
 */
function buildWavePath(
  gaugeR: number,
  amplitude: number,
  wavelength: number,
): string {
  const left = -gaugeR - wavelength;
  const right = gaugeR + wavelength * 2;
  // translateY(fillTop)로 최대 -gaugeR까지 끌어올려도 원의 맨 아래(+gaugeR)까지 항상 덮도록 여유를 둠.
  const bottom = gaugeR * 2 + amplitude + 4;
  const step = wavelength / 10;

  let d = `M ${left} ${bottom}`;
  for (let x = left; x <= right; x += step) {
    const y = amplitude * Math.sin((x / wavelength) * Math.PI * 2);
    d += ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  d += ` L ${right} ${bottom} Z`;
  return d;
}

/** 연결 모드에서, 드래그 중인 노드와 자석 반경 안에 들어온 가장 가까운 노드를 찾음(크기 무관, 같은 단계여도 연결 대상이 됨). */
function findMagnetTarget(
  draggedId: string,
  draggedX: number,
  draggedY: number,
  visibleNodes: RoadmapNode[],
  nodes: Record<string, RoadmapNode>,
  nodeSizeScale: number,
): string | null {
  const dragged = nodes[draggedId];
  if (!dragged) return null;

  let closestId: string | null = null;
  let closestDist = Infinity;

  for (const other of visibleNodes) {
    if (other.id === draggedId) continue;

    const dist = Math.hypot(
      other.position.x - draggedX,
      other.position.y - draggedY,
    );
    const threshold =
      (SIZE_LEVEL_DIAMETER[dragged.sizeLevel] * nodeSizeScale) / 2 +
      (SIZE_LEVEL_DIAMETER[other.sizeLevel] * nodeSizeScale) / 2 +
      MAGNET_PADDING;

    if (dist <= threshold && dist < closestDist) {
      closestId = other.id;
      closestDist = dist;
    }
  }

  return closestId;
}

/** 노드끼리 겹칠 때 벌리는 최소 여유 간격(px, world 단위). */
const OVERLAP_MARGIN = 6;

/**
 * 연결 모드가 아닐 때는 어떤 노드끼리도 안 겹치게 밀어냄(자석의 같은 극) — 드래그 중인
 * 노드는 마우스를 그대로 따라가고, 그 자리에 겹치게 된 다른(상대) 노드들이 밀려난다.
 * 크기 단계와 무관하게 모든 노드 쌍에 적용된다.
 */
function pushAwayOverlapping(
  draggedPos: Position,
  draggedId: string,
  sizeLevel: SizeLevel,
  visibleNodes: RoadmapNode[],
  nodeSizeScale: number,
): { id: string; position: Position }[] {
  const r1 = (SIZE_LEVEL_DIAMETER[sizeLevel] * nodeSizeScale) / 2;
  const pushes: { id: string; position: Position }[] = [];

  for (const other of visibleNodes) {
    if (other.id === draggedId) continue;

    const r2 = (SIZE_LEVEL_DIAMETER[other.sizeLevel] * nodeSizeScale) / 2;
    const minDist = r1 + r2 + OVERLAP_MARGIN;
    const dx = other.position.x - draggedPos.x;
    const dy = other.position.y - draggedPos.y;
    const dist = Math.hypot(dx, dy);

    if (dist >= minDist) continue;
    if (dist < 0.001) {
      pushes.push({
        id: other.id,
        position: { x: other.position.x + minDist, y: other.position.y },
      });
      continue;
    }
    const push = minDist - dist;
    pushes.push({
      id: other.id,
      position: {
        x: other.position.x + (dx / dist) * push,
        y: other.position.y + (dy / dist) * push,
      },
    });
  }

  return pushes;
}

/** 부모 기준으로 자식이 벗어날 수 있는 최대 거리에 더해지는 여유값(연결선 숨김 모드용). */
const PARENT_RANGE_SLACK = 40;

/**
 * 좌표가 부모 중심(parentPos)에서 최대 허용 거리보다 멀면, 그 방향을 유지한 채 경계선 위로 당겨온다.
 * parentPos는 부모의 raw 저장 위치가 아니라 "화면에 실제로 그려지는" 위치를 넘겨야 한다 —
 * 그래야 여러 단계 위 조상이 움직였을 때 그 변위가 자식 → 손자로 그대로 이어진다.
 */
function clampNearParent(
  x: number,
  y: number,
  parentPos: Position,
  parentSizeLevel: SizeLevel,
  childSizeLevel: SizeLevel,
  nodeSizeScale: number,
): Position {
  const parentRadius =
    (SIZE_LEVEL_DIAMETER[parentSizeLevel] * nodeSizeScale) / 2;
  const childRadius = (SIZE_LEVEL_DIAMETER[childSizeLevel] * nodeSizeScale) / 2;
  const maxRange = parentRadius + childRadius + PARENT_RANGE_SLACK;

  const dx = x - parentPos.x;
  const dy = y - parentPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxRange || dist === 0) return { x, y };

  const scale = maxRange / dist;
  return {
    x: parentPos.x + dx * scale,
    y: parentPos.y + dy * scale,
  };
}

type DragState =
  | {
      type: 'pan';
      startScreenX: number;
      startScreenY: number;
      startPanX: number;
      startPanY: number;
    }
  | {
      type: 'node';
      nodeId: string;
      startScreenX: number;
      startScreenY: number;
      startWorldX: number;
      startWorldY: number;
      /** 이 드래그에서 되돌리기 체크포인트를 이미 찍었는지 — 드래그당 한 번만 찍어야 함. */
      checkpointed: boolean;
    };

export function Canvas() {
  const nodes = useRoadmapStore((s) => s.nodes);
  const rootIds = useRoadmapStore((s) => s.rootIds);
  const moveNode = useRoadmapStore((s) => s.moveNode);
  const toggleCollapsed = useRoadmapStore((s) => s.toggleCollapsed);
  const setAllCollapsed = useRoadmapStore((s) => s.setAllCollapsed);
  const setNodeCollapsed = useRoadmapStore((s) => s.setNodeCollapsed);
  const toggleCompleted = useRoadmapStore((s) => s.toggleCompleted);
  const setNodeLabel = useRoadmapStore((s) => s.setNodeLabel);
  const setNodeStyle = useRoadmapStore((s) => s.setNodeStyle);
  const connectNodes = useRoadmapStore((s) => s.connectNodes);
  const disconnectNodes = useRoadmapStore((s) => s.disconnectNodes);
  const copySubtree = useRoadmapStore((s) => s.copySubtree);
  const pasteClipboard = useRoadmapStore((s) => s.pasteClipboard);
  const deleteNode = useRoadmapStore((s) => s.deleteNode);
  const clipboard = useRoadmapStore((s) => s.clipboard);
  const checkpoint = useRoadmapStore((s) => s.checkpoint);
  const undo = useRoadmapStore((s) => s.undo);
  const redo = useRoadmapStore((s) => s.redo);

  const zoom = useViewportStore((s) => s.zoom);
  const panX = useViewportStore((s) => s.panX);
  const panY = useViewportStore((s) => s.panY);
  const setViewportValues = useViewportStore((s) => s.setViewport);
  const pendingCommand = useViewportStore((s) => s.pendingCommand);
  const clearCommand = useViewportStore((s) => s.clearCommand);

  const showEdges = useSettingsStore((s) => s.showEdges);
  const nodeArrangement = useSettingsStore((s) => s.nodeArrangement);
  const alwaysShowProgress = useSettingsStore((s) => s.alwaysShowProgress);
  const nodeSizeScale = useSettingsStore((s) => s.nodeSizeScale);
  const labelSizeScale = useSettingsStore((s) => s.labelSizeScale);
  const connectMode = useSettingsStore((s) => s.connectMode);
  const rigidDragFormation = useSettingsStore((s) => s.rigidDragFormation);
  const isAligned = nodeArrangement === 'aligned';

  // sizeLevel(1~3)당 하나씩만 계산해 재사용 — 노드마다 매 렌더링 때 파형을 새로 계산하지 않도록.
  const wavePaths = useMemo(() => {
    const build = (sizeLevel: SizeLevel) => {
      const r = (SIZE_LEVEL_DIAMETER[sizeLevel] * nodeSizeScale) / 2;
      const amplitude = Math.max(1, r * 0.15);
      const wavelength = Math.max(8, r * 1.3);
      return { d: buildWavePath(r, amplitude, wavelength), wavelength };
    };
    return {
      1: build(1),
      2: build(2),
      3: build(3),
    } as Record<SizeLevel, { d: string; wavelength: number }>;
  }, [nodeSizeScale]);

  /** 지금 포인터로 붙잡고 드래그 중인 노드 — 정렬 모드에서 그 자손 서브트리의 모양을 고정하는 데도 씀. */
  const [grabbedNodeId, setGrabbedNodeId] = useState<string | null>(null);

  // 정렬 모드 전용: 부모 범위로 당겨오는 것("따라오기") + 형제끼리 겹치지 않게 살짝 밀어내는 것을 계산.
  // 겹침 해소는 클램프 이후 딱 한 번만 적용한다 — 클램프↔밀어내기를 여러 번 왕복하면 프레임마다
  // 결과가 크게 튈 수 있어(드래그 중 자식이 순간이동하듯 튀는 문제) 안정성을 위해 1패스로 제한.
  const alignedPositions = useMemo(() => {
    if (!isAligned) return null;

    const posMap: Record<string, Position> = {};
    const allNodes = Object.values(nodes);

    // 지금 드래그 중인 노드가 있고("드래그 시 하위 노드 고정" 설정이 켜져 있거나 접힌 노드라
    // 어차피 store에서 하위 트리를 통째로 옮기는 경우) 그 노드 + 모든 자손은 겹침 밀어내기를
    // 건너뛴다 — 안 그러면 부모를 옮기는 동안 다른 노드와의 거리에 따라 자손들의 부채꼴 모양이
    // 매 프레임 다르게 일그러진다. clampNearParent로 이미 정해진 상대 배치를 그대로 유지한 채
    // 부모를 따라 한 덩어리로만 움직이게 함. 설정이 꺼져 있으면(펼쳐진 노드 기준) 예전처럼
    // 자손도 개별적으로 clamp/밀어내기 대상이 되게 비워둔다.
    const grabbedSubtreeIds = new Set<string>();
    const grabbedNode = grabbedNodeId ? nodes[grabbedNodeId] : null;
    if (grabbedNode && (grabbedNode.collapsed || rigidDragFormation)) {
      const collect = (id: string) => {
        if (grabbedSubtreeIds.has(id)) return;
        grabbedSubtreeIds.add(id);
        const n = nodes[id];
        if (!n) return;
        for (const childId of n.childIds) collect(childId);
      };
      collect(grabbedNode.id);
    }

    function resolveClamped(node: RoadmapNode): Position {
      const cached = posMap[node.id];
      if (cached) return cached;
      let pos = node.position;
      if (node.parentId) {
        const parent = nodes[node.parentId];
        if (parent) {
          const parentPos = resolveClamped(parent);
          pos = clampNearParent(
            node.position.x,
            node.position.y,
            parentPos,
            parent.sizeLevel,
            node.sizeLevel,
            nodeSizeScale,
          );
        }
      }
      posMap[node.id] = pos;
      return pos;
    }
    for (const node of allNodes) resolveClamped(node);

    for (const node of allNodes) {
      if (grabbedSubtreeIds.has(node.id)) continue;
      const r1 = (SIZE_LEVEL_DIAMETER[node.sizeLevel] * nodeSizeScale) / 2;
      let pos = posMap[node.id];
      for (const other of allNodes) {
        if (other.id === node.id) continue;
        const otherPos = posMap[other.id];
        const r2 = (SIZE_LEVEL_DIAMETER[other.sizeLevel] * nodeSizeScale) / 2;
        const minDist = r1 + r2 + OVERLAP_MARGIN;
        const dx = pos.x - otherPos.x;
        const dy = pos.y - otherPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist) continue;
        if (dist < 0.001) {
          pos = { x: pos.x + minDist, y: pos.y };
          continue;
        }
        const push = minDist - dist;
        pos = { x: pos.x + (dx / dist) * push, y: pos.y + (dy / dist) * push };
      }
      posMap[node.id] = pos;
    }

    return posMap;
  }, [nodes, isAligned, nodeSizeScale, grabbedNodeId, rigidDragFormation]);

  function getBasePosition(node: RoadmapNode): Position {
    if (!isAligned) return node.position;
    return alignedPositions?.[node.id] ?? node.position;
  }

  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  /** 라벨 편집 인풋의 너비를 텍스트 폭에 맞춰(hug) 재기 위한 재사용 캔버스. */
  const measureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [magnetTargetId, setMagnetTargetId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  /** 연결 모드에서 클릭으로 첫 번째로 고른 노드 — 다음 클릭 대상과 연결/연결 해제됨. */
  const [connectSelectedId, setConnectSelectedId] = useState<string | null>(
    null,
  );
  /** 노드 우클릭 시 뜨는 컨텍스트 메뉴 — 화면 좌표(clientX/Y) 기준. */
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
  } | null>(null);
  /** 컨텍스트 메뉴의 "편집"으로 여는 도형/색상 편집 패널. */
  const [editPanel, setEditPanel] = useState<{
    x: number;
    y: number;
    nodeId: string;
  } | null>(null);
  /** 편집 패널 세션 중 색상 드래그로 여러 번 바뀌어도 되돌리기는 한 단계로 묶기 위한 플래그. */
  const editPanelCheckpointedRef = useRef(false);
  /** 라벨 더블클릭으로 이름을 고치고 있는 노드. */
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [transition, setTransition] = useState<MergeTransition | null>(null);
  const [connectImpact, setConnectImpact] = useState<ConnectImpact | null>(
    null,
  );
  const [absorbImpact, setAbsorbImpact] = useState<AbsorbImpact | null>(null);
  const transitionRafRef = useRef<number | null>(null);
  const connectImpactRafRef = useRef<number | null>(null);
  const absorbImpactRafRef = useRef<number | null>(null);

  function startConnectImpact(x: number, y: number, baseRadius: number) {
    const start = performance.now();
    let finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      if (connectImpactRafRef.current)
        cancelAnimationFrame(connectImpactRafRef.current);
      connectImpactRafRef.current = null;
      setConnectImpact(null);
    }

    function step(now: number) {
      const progress = Math.min(1, (now - start) / CONNECT_IMPACT_MS);
      setConnectImpact({ x, y, baseRadius, progress });
      if (progress < 1) {
        connectImpactRafRef.current = requestAnimationFrame(step);
      } else {
        finish();
      }
    }
    if (connectImpactRafRef.current)
      cancelAnimationFrame(connectImpactRafRef.current);
    connectImpactRafRef.current = requestAnimationFrame(step);
    setTimeout(finish, CONNECT_IMPACT_MS + 80);
  }

  /**
   * 부모가 하위를 흡수하는 중, 각 직속 자식이 부모 표면에 닿는 순간(ABSORB_TRIGGER_PROGRESS)
   * 그 자식이 닿은 각도 쪽 부모 표면이 움푹 들어갔다 차오름. directChildren이 여러 개면 각자 따로 발동.
   */
  function startAbsorbImpact(
    parent: RoadmapNode,
    directChildren: RoadmapNode[],
  ) {
    if (directChildren.length === 0) return;
    const parentBase = getBasePosition(parent);
    const nowStart = performance.now();
    let maxDur = 0;

    const dents: AbsorbDent[] = directChildren.map((child) => {
      const childBase = getBasePosition(child);
      const dx = childBase.x - parentBase.x;
      const dy = childBase.y - parentBase.y;
      const dur = 320 + Math.random() * 130;
      maxDur = Math.max(maxDur, dur);
      return {
        childId: child.id,
        angle: Math.atan2(dy, dx),
        born: nowStart,
        dur,
      };
    });

    setAbsorbImpact({ parentId: parent.id, dents, now: nowStart });

    function step(now: number) {
      setAbsorbImpact((prev) =>
        prev && prev.parentId === parent.id ? { ...prev, now } : prev,
      );
      if (now - nowStart < maxDur + 80) {
        absorbImpactRafRef.current = requestAnimationFrame(step);
      } else {
        absorbImpactRafRef.current = null;
        setAbsorbImpact(null);
      }
    }
    if (absorbImpactRafRef.current)
      cancelAnimationFrame(absorbImpactRafRef.current);
    absorbImpactRafRef.current = requestAnimationFrame(step);
  }

  function startMergeTransition(
    parentId: string,
    direction: 'collapsing' | 'expanding',
    /** 기본 동작(단일 노드 toggleCollapsed) 대신 실행할 완료 콜백 — 모두 접기/펼치기처럼
     *  여러 노드를 순차 애니메이션으로 이어붙일 때, 히스토리를 노드별로 쌓지 않고
     *  호출한 쪽에서 직접 상태 반영 시점을 제어하기 위해 씀. */
    onDone?: () => void,
  ) {
    const parent = nodes[parentId];
    if (!parent) return;
    const {
      ids: descendantIds,
      depths: descendantDepths,
      maxDepth,
    } = collectDescendantsWithDepth(parent, nodes);
    const directChildren = parent.childIds
      .map((id) => nodes[id])
      .filter((n): n is RoadmapNode => !!n);
    // 흡수는 깊이 레벨 수만큼 순차적으로 진행되므로, 레벨 하나당 걸리는 체감 시간(MERGE_ANIMATION_MS)이
    // 늘 일정하게 유지되도록 전체 길이를 레벨 수에 비례해서 늘린다. 확장은 깊이 캐스케이드가 없으므로 그대로.
    const durationMs =
      direction === 'collapsing'
        ? MERGE_ANIMATION_MS * Math.max(1, maxDepth)
        : MERGE_ANIMATION_MS;
    const start = performance.now();
    let finished = false;
    let impactFired = false;

    function finish() {
      if (finished) return;
      finished = true;
      if (transitionRafRef.current)
        cancelAnimationFrame(transitionRafRef.current);
      transitionRafRef.current = null;
      // collapsing이면 접기 애니메이션이 끝난 지금 collapsed로, expanding이면 펼치기 애니메이션이
      // 끝난 지금 collapsed 해제로 — 어느 방향이든 애니메이션이 다 끝난 뒤에야 실제 상태를 바꿔서,
      // 정적 레이아웃이 애니메이션보다 먼저 반영되며 잠깐 깜빡이는 문제를 막는다.
      if (onDone) {
        onDone();
      } else {
        toggleCollapsed(parentId);
      }
      setTransition(null);
    }

    function step(now: number) {
      const progress = Math.min(1, (now - start) / durationMs);
      // 흡수 중 직속 자식이 부모 표면에 닿는 순간, 그때 한 번만 튕김/패임 이펙트 발동.
      // 직속 자식(depth=1)은 depth 캐스케이드 때문에 전역 progress가 아니라 "자기 구간" 안에서의
      // 진행도로 판단해야 한다 — 그래야 하위 레벨이 먼저 끝난 뒤 자식 차례가 됐을 때 정확히 맞음.
      if (direction === 'collapsing' && !impactFired) {
        const childLocalRaw = depthLocalRaw(progress, 1, maxDepth);
        if (childLocalRaw > ABSORB_TRIGGER_PROGRESS) {
          impactFired = true;
          startAbsorbImpact(parent, directChildren);
        }
      }
      setTransition({
        parentId,
        direction,
        progress,
        descendantIds,
        descendantDepths,
        maxDepth,
      });
      if (progress < 1) {
        transitionRafRef.current = requestAnimationFrame(step);
      } else {
        finish();
      }
    }
    if (transitionRafRef.current)
      cancelAnimationFrame(transitionRafRef.current);
    transitionRafRef.current = requestAnimationFrame(step);
    // 탭이 백그라운드라 rAF가 멈춰도(예: 다른 창으로 전환) 상태 전환은 반드시 끝나도록 보강.
    setTimeout(finish, durationMs + 80);
  }

  /**
   * 툴바의 "모두 접기": 각 루트별로 흡수 애니메이션을 순서대로 재생 — 애니메이션 자체는
   * collectDescendantsWithDepth가 이미 몇 단계든 한 번에 캐스케이드로 처리해주므로 루트 단위로만
   * 실행하면 충분함. 화면에 보이는 전환이 전부 끝난 뒤에 한 번에 모든 노드의 collapsed를
   * true로 맞춰서(감춰진 손자 노드까지) 되돌리기 한 단계로 남긴다.
   */
  function runCollapseAll() {
    const targets = rootIds.filter((id) => {
      const n = nodes[id];
      return n && n.childIds.length > 0 && !n.collapsed;
    });
    if (targets.length === 0) {
      setAllCollapsed(true);
      return;
    }
    function step(i: number) {
      if (i >= targets.length) {
        setAllCollapsed(true);
        return;
      }
      startMergeTransition(targets[i], 'collapsing', () => step(i + 1));
    }
    step(0);
  }

  /**
   * 툴바의 "모두 펼치기": 펼치기 애니메이션은 한 번에 한 단계(직속 자식)만 드러내므로,
   * 루트부터 시작해 방금 드러난 자식 중 아직 접혀있고 자식이 있는 노드를 계속 큐에 넣어
   * 트리 전체가 펼쳐질 때까지 단계별로 이어붙인다. 매 단계마다 store를 직접 바꾸므로
   * 시작 전에 checkpoint 한 번으로 전체를 되돌리기 한 단계에 묶는다.
   */
  function runExpandAll() {
    const queue = rootIds.filter((id) => {
      const n = nodes[id];
      return n && n.childIds.length > 0 && n.collapsed;
    });
    if (queue.length === 0) return;
    checkpoint();
    function step() {
      const id = queue.shift();
      if (!id) return;
      const current = useRoadmapStore.getState().nodes[id];
      if (!current) {
        step();
        return;
      }
      startMergeTransition(id, 'expanding', () => {
        setNodeCollapsed(id, false);
        for (const childId of current.childIds) {
          const child = useRoadmapStore.getState().nodes[childId];
          if (child && child.childIds.length > 0 && child.collapsed) {
            queue.push(childId);
          }
        }
        step();
      });
    }
    step();
  }

  useEffect(() => {
    return () => {
      if (transitionRafRef.current)
        cancelAnimationFrame(transitionRafRef.current);
      if (connectImpactRafRef.current)
        cancelAnimationFrame(connectImpactRafRef.current);
      if (absorbImpactRafRef.current)
        cancelAnimationFrame(absorbImpactRafRef.current);
    };
  }, []);

  /**
   * 자기 자신의 직속 부모(transition.parentId가 아니라 node.parentId) 쪽으로 합쳐지고, 그 부모의
   * 위치도 재귀적으로 이 함수로 구한다 — 부모가 아직 자기 차례가 안 됐으면 제자리(base)를 반환하고,
   * 부모 차례가 되면 부모도 "자기" 부모 쪽으로 움직인 위치를 반환한다. 그래서 최하위 노드는 먼저
   * (아직 안 움직이는) 직속 부모에게 합쳐지고, 그 부모가 다 합쳐진 뒤에야(mergedAmount=1이 되어
   * 부모 위치와 정확히 겹친 채로) 그 부모가 자기 부모 쪽으로 이어서 움직이는 진짜 캐스케이드가 된다.
   */
  function getRenderPosition(node: RoadmapNode): { x: number; y: number } {
    const base = getBasePosition(node);
    if (!transition || !transition.descendantIds.has(node.id)) return base;
    if (!node.parentId) return base;
    const parent = nodes[node.parentId];
    if (!parent) return base;
    const parentPos = getRenderPosition(parent);
    const mergedAmount = computeMergedAmount(node, transition);
    return {
      x: base.x + (parentPos.x - base.x) * mergedAmount,
      y: base.y + (parentPos.y - base.y) * mergedAmount,
    };
  }

  useEffect(() => {
    if (!connectMode) setConnectSelectedId(null);
  }, [connectMode]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setContextMenu(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId) {
        e.preventDefault();
        deleteNode(selectedNodeId);
        setSelectedNodeId(null);
        setContextMenu(null);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'c' && selectedNodeId) {
        e.preventDefault();
        copySubtree(selectedNodeId);
      } else if (e.key === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        redo();
      } else if (e.key === 'z') {
        e.preventDefault();
        undo();
      } else if (e.key === 'y') {
        e.preventDefault();
        redo();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeId, copySubtree, pasteClipboard, deleteNode, undo, redo]);

  useEffect(() => {
    if (!pendingCommand || !svgRef.current) return;

    if (pendingCommand === 'reset') {
      setViewportValues(1, 0, 0);
    } else if (pendingCommand === 'collapse-all') {
      runCollapseAll();
    } else if (pendingCommand === 'expand-all') {
      runExpandAll();
    } else if (pendingCommand === 'center-root') {
      const rootNode = rootIds.length > 0 ? nodes[rootIds[0]] : null;
      if (rootNode) {
        const rect = svgRef.current.getBoundingClientRect();
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        setViewportValues(
          zoom,
          centerX - rootNode.position.x * zoom,
          centerY - rootNode.position.y * zoom,
        );
      }
    } else {
      const rect = svgRef.current.getBoundingClientRect();
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const factor = pendingCommand === 'zoom-in' ? 1.5 : 1 / 1.5;
      const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      const worldX = (centerX - panX) / zoom;
      const worldY = (centerY - panY) / zoom;
      setViewportValues(
        newZoom,
        centerX - worldX * newZoom,
        centerY - worldY * newZoom,
      );
    }
    clearCommand();
  }, [
    pendingCommand,
    zoom,
    panX,
    panY,
    setViewportValues,
    clearCommand,
    nodes,
    rootIds,
  ]);

  const nodeList = Object.values(nodes).filter((node) =>
    isNodeVisible(node, nodes),
  );

  // 흡수/확장 트랜지션 중인 부모+자식은 goo 블롭 그룹이 이미 그려주고 있으므로, 평소 노드 렌더링
  // 목록에서는 빼야 한다 — 안 그러면 뭉개진 블롭 위에 원래 모양의 노드가 그대로 겹쳐서, "합쳐지는데
  // 작은 노드들이 안 사라지고 겹쳐 보이는" 이중 렌더링 문제가 생긴다. 연결선(edge)은 페이드로 이미
  // 자연스럽게 처리되고 있어서 그대로 두고, 노드 도형/라벨에만 적용한다.
  const transitionHiddenIds = transition
    ? new Set<string>([transition.parentId, ...transition.descendantIds])
    : null;
  const staticNodeList = transitionHiddenIds
    ? nodeList.filter((node) => !transitionHiddenIds.has(node.id))
    : nodeList;

  // hover/드래그 중인 노드가 속한 트리 전체(조상+자손 다)는 또렷하게 두고, 그 트리와 아예
  // 연결이 안 된(다른 루트에 속한) 노드만 흐리게 — 직접 연결된 이웃만 남기던 예전 방식과 달리,
  // 같은 트리 안에 있으면 몇 단계 떨어져 있어도 전부 보이게 함.
  // grabbed가 hover보다 우선(드래그 중 포인터 캡처로 hover가 꼬일 수 있어서).
  // 단, 흡수/확장 애니메이션이 재생 중일 때는 끔 — 클릭한 노드가 여전히 hover 상태로 남아 있어서
  // 안 그러면 애니메이션 내내 나머지 캔버스 전체가 흐려진 채로 있게 되는데, 그건 그냥 "노드가 점성
  // 있게 이동해서 합쳐지는" 것과 무관한 딴 효과라 애니메이션 중엔 방해만 됨.
  const activeNodeId = transition ? null : (grabbedNodeId ?? hoveredNodeId);
  const activeNode = activeNodeId ? nodes[activeNodeId] : null;
  const focusIds = activeNode
    ? collectConnectedComponent(activeNode.id, nodes)
    : null;
  const DIM_OPACITY = 0.28;

  function handleBackgroundPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setSelectedNodeId(null);
    setConnectSelectedId(null);
    setContextMenu(null);
    dragRef.current = {
      type: 'pan',
      startScreenX: e.clientX,
      startScreenY: e.clientY,
      startPanX: panX,
      startPanY: panY,
    };
  }

  function handleNodePointerDown(
    e: React.PointerEvent<SVGGElement>,
    nodeId: string,
  ) {
    e.stopPropagation();
    setContextMenu(null);
    // 우클릭(컨텍스트 메뉴용)은 드래그/클릭 토글 로직을 타면 안 되므로 여기서 걸러냄.
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setSelectedNodeId(nodeId);
    setGrabbedNodeId(nodeId);
    const node = nodes[nodeId];
    dragRef.current = {
      type: 'node',
      nodeId,
      startScreenX: e.clientX,
      startScreenY: e.clientY,
      startWorldX: node.position.x,
      startWorldY: node.position.y,
      checkpointed: false,
    };
  }

  function handleNodeContextMenu(
    e: React.MouseEvent<SVGGElement>,
    nodeId: string,
  ) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startScreenX;
    const dy = e.clientY - drag.startScreenY;

    if (drag.type === 'pan') {
      setViewportValues(zoom, drag.startPanX + dx, drag.startPanY + dy);
    } else {
      let nx = drag.startWorldX + dx / zoom;
      let ny = drag.startWorldY + dy / zoom;

      if (isAligned) {
        const node = nodes[drag.nodeId];
        const parent = node?.parentId ? nodes[node.parentId] : null;
        if (node && parent) {
          const parentBase = getBasePosition(parent);
          const clamped = clampNearParent(
            nx,
            ny,
            parentBase,
            parent.sizeLevel,
            node.sizeLevel,
            nodeSizeScale,
          );
          nx = clamped.x;
          ny = clamped.y;
        }
      }

      // 드래그 중 moveNode는 프레임마다 호출되므로, 되돌리기 체크포인트는 이 드래그의
      // 첫 이동 시점에 딱 한 번만 찍는다 — 안 그러면 되돌리기 한 번에 1px씩만 되돌아감.
      if (!drag.checkpointed) {
        checkpoint();
        drag.checkpointed = true;
      }
      moveNode(drag.nodeId, nx, ny);

      const draggedNode = nodes[drag.nodeId];

      if (connectMode) {
        // 연결 모드: 겹침 방지 없이 자유롭게 겹치고, 크기 무관하게 자석처럼 끌어당겨 연결 대상 표시.
        setMagnetTargetId(
          findMagnetTarget(drag.nodeId, nx, ny, nodeList, nodes, nodeSizeScale),
        );
      } else {
        // 기본 모드: 연결 없음, 어떤 노드와도 겹치지 않도록 상대를 밀어냄.
        // "드래그 시 하위 노드 고정" 설정이 켜져 있거나 접힌 노드면(어차피 store가 하위 트리를
        // 통째로 옮김) 그 하위 트리는 moveNode가 이미 부모와 고정된 대형으로 같이 옮겨놓은
        // 상태라 겹침 회피 대상에서 빼야 한다 — 안 그러면 부모가 자기 자손과 가까워질 때마다
        // 자손이 또 밀려나면서 원래 모양이 흐트러진다. 설정이 꺼져 있으면(펼쳐진 노드 기준)
        // 하위 노드는 원래처럼 독립적으로 겹침 회피 대상이 되게 비워둔다.
        if (draggedNode) {
          const draggedSubtreeIds =
            draggedNode.collapsed || rigidDragFormation
              ? collectDescendantsWithDepth(draggedNode, nodes).ids
              : new Set<string>();
          const pushCandidates = nodeList.filter(
            (n) => !draggedSubtreeIds.has(n.id),
          );
          const pushes = pushAwayOverlapping(
            { x: nx, y: ny },
            drag.nodeId,
            draggedNode.sizeLevel,
            pushCandidates,
            nodeSizeScale,
          );
          for (const p of pushes) moveNode(p.id, p.position.x, p.position.y);
        }
        setMagnetTargetId(null);
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (drag?.type === 'node') {
      const dx = e.clientX - drag.startScreenX;
      const dy = e.clientY - drag.startScreenY;
      if (Math.hypot(dx, dy) < CLICK_DRAG_THRESHOLD) {
        if (connectMode) {
          const clickedId = drag.nodeId;
          if (connectSelectedId === null) {
            setConnectSelectedId(clickedId);
          } else if (connectSelectedId === clickedId) {
            // 같은 노드를 다시 클릭하면 선택 취소.
            setConnectSelectedId(null);
          } else {
            const a = nodes[connectSelectedId];
            const b = nodes[clickedId];
            if (a && b) {
              const alreadyConnected =
                a.parentId === b.id || b.parentId === a.id;
              if (alreadyConnected) {
                disconnectNodes(a.id, b.id);
              } else {
                const didConnect = connectNodes(a.id, b.id);
                if (didConnect) {
                  const midX = (a.position.x + b.position.x) / 2;
                  const midY = (a.position.y + b.position.y) / 2;
                  const aRadius =
                    (SIZE_LEVEL_DIAMETER[a.sizeLevel] * nodeSizeScale) / 2;
                  const bRadius =
                    (SIZE_LEVEL_DIAMETER[b.sizeLevel] * nodeSizeScale) / 2;
                  startConnectImpact(midX, midY, Math.max(aRadius, bRadius));
                }
              }
            }
            setConnectSelectedId(null);
          }
        } else {
          const node = nodes[drag.nodeId];
          if (node.childIds.length > 0) {
            if (node.collapsed) {
              startMergeTransition(drag.nodeId, 'expanding');
            } else {
              startMergeTransition(drag.nodeId, 'collapsing');
            }
          } else {
            toggleCompleted(drag.nodeId);
          }
        }
      } else if (magnetTargetId) {
        const draggedNode = nodes[drag.nodeId];
        const targetNode = nodes[magnetTargetId];
        const didConnect = connectNodes(drag.nodeId, magnetTargetId);
        if (didConnect && draggedNode && targetNode) {
          const midX = (draggedNode.position.x + targetNode.position.x) / 2;
          const midY = (draggedNode.position.y + targetNode.position.y) / 2;
          const draggedRadius =
            (SIZE_LEVEL_DIAMETER[draggedNode.sizeLevel] * nodeSizeScale) / 2;
          const targetRadius =
            (SIZE_LEVEL_DIAMETER[targetNode.sizeLevel] * nodeSizeScale) / 2;
          startConnectImpact(midX, midY, Math.max(draggedRadius, targetRadius));
        }
      }
    }
    dragRef.current = null;
    setMagnetTargetId(null);
    setGrabbedNodeId(null);
  }

  function handleWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const rect = svgRef.current!.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    const zoomFactor = Math.exp(-e.deltaY * 0.003);
    const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * zoomFactor));

    const worldX = (cursorX - panX) / zoom;
    const worldY = (cursorY - panY) / zoom;

    setViewportValues(
      newZoom,
      cursorX - worldX * newZoom,
      cursorY - worldY * newZoom,
    );
  }

  return (
    <>
      <svg
        ref={svgRef}
        className="roadmap-canvas"
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <defs>
          {/*
          필터 영역(x/y/width/height)은 이 그룹(부모+모든 자식)의 바운딩 박스 기준 퍼센트라서,
          흡수 대상 서브트리가 넓게 퍼져 있을수록 실제 필요한 것보다 훨씬 큰 영역을 매 프레임
          블러/터뷸런스 처리하게 되어 렉의 원인이 됐다. blur(stdDeviation 9)에 필요한 여유는
          대략 3*stdDeviation≈27px 수준이라, 300% 여유는 과함 — 여유를 줄여서 계산량을 낮춤.
        */}
          <filter
            id={GOO_FILTER_ID}
            x="-25%"
            y="-25%"
            width="150%"
            height="150%"
          >
            {/*
            경계를 살짝 비틀어서 완전한 원/타원이 아니라 표면장력으로 울퉁불퉁한 액체 외곽선처럼 보이게 함.
            numOctaves는 2→1로 낮춤 — 이 필터가 애니메이션 매 프레임 다시 계산되는데 옥타브가 늘수록
            계산량이 배로 늘어나서 렉의 또 다른 원인이었음. scale=5로 흔들림 자체가 작아서 옥타브를
            줄여도 시각적 차이는 거의 안 느껴짐.
          */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.045 0.06"
              numOctaves={1}
              seed={7}
              result="wobbleNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="wobbleNoise"
              scale={5}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wobbled"
            />
            <feGaussianBlur in="wobbled" stdDeviation="7" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"
            />
          </filter>
          {/*
            점 그리드: 월드 좌표계 기준 24px 간격으로 점을 찍고, patternTransform에 pan/zoom을
            그대로 반영해서 캔버스 콘텐츠와 같이 움직이고 같이 확대/축소되게 함.
          */}
          <pattern
            id={GRID_DOT_PATTERN_ID}
            patternUnits="userSpaceOnUse"
            width={GRID_SIZE}
            height={GRID_SIZE}
            patternTransform={`translate(${panX}, ${panY}) scale(${zoom})`}
          >
            <circle
              cx={GRID_SIZE / 2}
              cy={GRID_SIZE / 2}
              r={1.4}
              fill="rgba(52, 52, 52, 0.22)"
            />
          </pattern>
        </defs>

        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={`url(#${GRID_DOT_PATTERN_ID})`}
          pointerEvents="none"
        />

        <g transform={`translate(${panX}, ${panY}) scale(${zoom})`}>
          {showEdges &&
            nodeList.map((node) => {
              if (!node.parentId) return null;
              const parent = nodes[node.parentId];
              if (!parent) return null;
              const from = getRenderPosition(parent);
              const to = getRenderPosition(node);
              const touchesActive =
                activeNodeId !== null &&
                (node.id === activeNodeId || parent.id === activeNodeId);
              const isEdgeDimmed = focusIds !== null && !touchesActive;
              // 흡수/확장 중인 연결선은 노드 움직임과 순서를 맞춰서 나타나거나 사라짐 —
              // 접힐 땐 선이 먼저 옅어지며 사라지고 나서 노드가 합쳐지고, 펼쳐질 땐 노드가 먼저
              // 자리를 거의 다 잡은 뒤에야(EDGE_REVEAL_START 이후) 선이 뒤따라 생긴다.
              // (이 값은 이미 매 프레임 계산된 값이라, hover용 150ms CSS transition을 얹으면 오히려
              // 한 박자 밀려 보이므로 이 경우엔 transition을 끈다.)
              const isTransitioning =
                transition !== null && transition.descendantIds.has(node.id);
              let transitionOpacity = 1;
              if (isTransitioning) {
                if (transition!.direction === 'collapsing') {
                  transitionOpacity =
                    1 - computeMergedAmount(node, transition!);
                } else {
                  transitionOpacity = Math.max(
                    0,
                    (transition!.progress - EDGE_REVEAL_START) /
                      (1 - EDGE_REVEAL_START),
                  );
                }
              }
              const opacity = Math.min(
                isEdgeDimmed ? DIM_OPACITY : 1,
                transitionOpacity,
              );
              return (
                <line
                  key={`edge-${node.id}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={touchesActive ? '#9a9aad' : '#4b4b55'}
                  strokeWidth={touchesActive ? 1.5 : 1}
                  opacity={opacity}
                  style={
                    isTransitioning
                      ? undefined
                      : {
                          transition:
                            'opacity 150ms ease-out, stroke 150ms ease-out',
                        }
                  }
                />
              );
            })}

          {transition && (
            <g filter={`url(#${GOO_FILTER_ID})`}>
              {(() => {
                const parent = nodes[transition.parentId];
                if (!parent) return null;
                const blobIds = [
                  transition.parentId,
                  ...transition.descendantIds,
                ];
                const activeDents =
                  absorbImpact && absorbImpact.parentId === transition.parentId
                    ? absorbImpact
                    : null;
                return blobIds.map((id) => {
                  const n = nodes[id];
                  if (!n) return null;
                  const pos = getRenderPosition(n);
                  const r =
                    ((SIZE_LEVEL_DIAMETER[n.sizeLevel] * nodeSizeScale) / 2) *
                    GOO_SIZE_COMPENSATION;
                  const blobColor =
                    getNodeProgress(n.id, nodes) === 100
                      ? PROGRESS_ACCENT_COLOR[n.sizeLevel]
                      : n.fillColor;

                  if (id === transition.parentId) {
                    if (activeDents && activeDents.dents.length > 0) {
                      return (
                        <path
                          key={`goo-${id}`}
                          d={buildDentedCirclePath(
                            pos.x,
                            pos.y,
                            r,
                            activeDents.dents,
                            activeDents.now,
                          )}
                          fill={blobColor}
                        />
                      );
                    }
                    return (
                      <circle
                        key={`goo-${id}`}
                        cx={pos.x}
                        cy={pos.y}
                        r={r}
                        fill={blobColor}
                      />
                    );
                  }

                  // 스트레치 없이 goo 필터 자체가 방울 뭉침을 만들도록 맡김 — 원 그대로 이동만 시킴.
                  return (
                    <circle
                      key={`goo-${id}`}
                      cx={pos.x}
                      cy={pos.y}
                      r={r}
                      fill={blobColor}
                    />
                  );
                });
              })()}
            </g>
          )}

          {(() => {
            function renderNode(node: RoadmapNode) {
              const radius =
                (SIZE_LEVEL_DIAMETER[node.sizeLevel] * nodeSizeScale) / 2;
              const hiddenCount = node.collapsed
                ? countDescendants(node, nodes)
                : 0;
              const renderPos = getRenderPosition(node);
              const isComplete = getNodeProgress(node.id, nodes) === 100;
              const baseColor = resolveNodeRenderColor(
                node.fillColor,
                node.colorLevel,
              );
              const renderColor = isComplete
                ? PROGRESS_ACCENT_COLOR[node.sizeLevel]
                : baseColor;
              const isHovered = node.id === hoveredNodeId;
              const isActive = node.id === activeNodeId;
              // 흡수 트랜지션이 끝나 정적 렌더링으로 돌아온 뒤에도, 패임 이펙트의 남은 꼬리(dur)가
              // 아직 안 끝났을 수 있어 여기서도 이어서 그려줌(원(circle) 모양 노드에 한해).
              const tailDents =
                node.shape === 'circle' &&
                absorbImpact &&
                absorbImpact.parentId === node.id &&
                absorbImpact.dents.length > 0
                  ? absorbImpact
                  : null;
              return (
                <g
                  key={node.id}
                  transform={`translate(${renderPos.x}, ${renderPos.y})`}
                  onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                  onContextMenu={(e) => handleNodeContextMenu(e, node.id)}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() =>
                    setHoveredNodeId((current) =>
                      current === node.id ? null : current,
                    )
                  }
                  className="roadmap-node"
                >
                  {isActive && (
                    <circle
                      r={radius + 5}
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.55)"
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                  )}
                  {(node.id === magnetTargetId ||
                    node.id === connectSelectedId) && (
                    <circle
                      r={radius + 6}
                      fill="none"
                      stroke="#ffd166"
                      strokeWidth={2}
                      pointerEvents="none"
                    />
                  )}
                  {tailDents ? (
                    <path
                      d={buildDentedCirclePath(
                        0,
                        0,
                        radius,
                        tailDents.dents,
                        tailDents.now,
                      )}
                      fill={renderColor}
                    />
                  ) : (
                    <RoadmapNodeShape
                      shape={node.shape}
                      radius={radius}
                      fill={renderColor}
                    />
                  )}
                  {(isHovered || alwaysShowProgress) &&
                    (() => {
                      const progress = getNodeProgress(node.id, nodes);
                      const gaugeR = radius;
                      const clipId = `gauge-clip-${node.id}`;
                      const fillTop = gaugeR - (progress / 100) * (gaugeR * 2);
                      const wave = wavePaths[node.sizeLevel];
                      return (
                        <g pointerEvents="none">
                          <clipPath id={clipId}>
                            <circle r={gaugeR} />
                          </clipPath>
                          <circle r={gaugeR} fill={baseColor} />
                          <g clipPath={`url(#${clipId})`}>
                            <g
                              style={{
                                transform: `translateY(${fillTop}px)`,
                                transition: 'transform 300ms ease-out',
                              }}
                            >
                              <g
                                className={
                                  progress < 100
                                    ? 'progress-wave-loop'
                                    : undefined
                                }
                                style={{
                                  ['--wave-shift' as string]: `${-wave.wavelength}px`,
                                }}
                              >
                                <path
                                  d={wave.d}
                                  fill={PROGRESS_ACCENT_COLOR[node.sizeLevel]}
                                />
                              </g>
                            </g>
                          </g>
                          <circle
                            r={gaugeR}
                            fill="none"
                            stroke={node.borderColor}
                            strokeWidth={1}
                          />
                          <text
                            y={-gaugeR - 6}
                            textAnchor="middle"
                            fontSize={9}
                            fill="#e5e5ea"
                          >
                            {progress}%
                          </text>
                        </g>
                      );
                    })()}
                  {hiddenCount > 0 && (
                    <g
                      transform={`translate(${radius * 0.7}, ${-radius * 0.7})`}
                      pointerEvents="none"
                    >
                      <circle
                        r={7}
                        fill="#e0a458"
                        stroke="#1a1a1f"
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9}
                        fill="#1a1a1f"
                      >
                        {hiddenCount}
                      </text>
                    </g>
                  )}
                </g>
              );
            }

            // 흐려질(dimmed) 노드들은 하나의 그룹으로 묶어서 opacity를 한 번만 적용한다 — 노드별로
            // 각자 opacity를 주면, 흐려진 노드끼리 화면에서 겹칠 때 서로 반투명하게 비쳐 보인다.
            // 그룹으로 묶으면 겹치는 노드끼리는 먼저 서로 불투명하게 합성된 뒤 그 결과만 함께 흐려져
            // "겹친 부분이 비쳐 보이는" 문제가 생기지 않는다.
            const dimmedNodes = focusIds
              ? staticNodeList.filter((node) => !focusIds.has(node.id))
              : [];
            const focusedNodes = focusIds
              ? staticNodeList.filter((node) => focusIds.has(node.id))
              : staticNodeList;

            return (
              <>
                {dimmedNodes.length > 0 && (
                  <g
                    opacity={DIM_OPACITY}
                    style={{ transition: 'opacity 150ms ease-out' }}
                  >
                    {dimmedNodes.map(renderNode)}
                  </g>
                )}
                {focusedNodes.map(renderNode)}
              </>
            );
          })()}

          {connectImpact &&
            (() => {
              // 연결 성공 시 짧게 반짝 터지는 작은 임펙트 — 자석 하이라이트와 같은 색으로 통일감을 줌.
              const eased = easeOutCubic(connectImpact.progress);
              const ringRadius = connectImpact.baseRadius * (0.5 + eased * 0.9);
              const opacity = 1 - connectImpact.progress;
              const flashOpacity = Math.max(
                0,
                1 - connectImpact.progress * 2.5,
              );
              return (
                <>
                  <circle
                    cx={connectImpact.x}
                    cy={connectImpact.y}
                    r={connectImpact.baseRadius * 0.6}
                    fill="#ffd166"
                    opacity={flashOpacity}
                    pointerEvents="none"
                  />
                  <circle
                    cx={connectImpact.x}
                    cy={connectImpact.y}
                    r={ringRadius}
                    fill="none"
                    stroke="#ffd166"
                    strokeWidth={2 * (1 - connectImpact.progress) + 1}
                    opacity={opacity}
                    pointerEvents="none"
                  />
                </>
              );
            })()}
        </g>

        <g className="roadmap-labels">
          {staticNodeList.map((node) => {
            const diameter =
              SIZE_LEVEL_DIAMETER[node.sizeLevel] * nodeSizeScale;
            const renderedDiameter = diameter * zoom;
            if (renderedDiameter < LABEL_MIN_RENDERED_DIAMETER) return null;

            const pos = getRenderPosition(node);
            const screenX = pos.x * zoom + panX;
            const screenY = pos.y * zoom + panY;
            const fontSize =
              Math.min(13, Math.max(11, renderedDiameter * 0.3)) *
              labelSizeScale;

            const isLabelDimmed = focusIds !== null && !focusIds.has(node.id);
            if (node.id === editingNodeId) return null;

            return (
              <text
                key={node.id}
                x={screenX}
                y={screenY + renderedDiameter / 2 + 14}
                textAnchor="middle"
                fontSize={fontSize}
                fill="#c9c9ce"
                opacity={isLabelDimmed ? DIM_OPACITY : 1}
                style={{ transition: 'opacity 150ms ease-out', cursor: 'text' }}
                pointerEvents="auto"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingNodeId(node.id);
                  setEditingText(node.label);
                }}
              >
                {node.label}
              </text>
            );
          })}
        </g>
      </svg>
      {contextMenu && (
        <NodeContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          canPaste={clipboard !== null}
          onCopy={() => copySubtree(contextMenu.nodeId)}
          onPaste={() => pasteClipboard()}
          onRename={() => {
            const node = nodes[contextMenu.nodeId];
            if (!node) return;
            setEditingNodeId(node.id);
            setEditingText(node.label);
          }}
          onEdit={() => {
            editPanelCheckpointedRef.current = false;
            setEditPanel({
              x: contextMenu.x,
              y: contextMenu.y,
              nodeId: contextMenu.nodeId,
            });
          }}
          onDelete={() => {
            deleteNode(contextMenu.nodeId);
            setSelectedNodeId((current) =>
              current === contextMenu.nodeId ? null : current,
            );
          }}
          onClose={() => setContextMenu(null)}
        />
      )}
      {editPanel &&
        (() => {
          const node = nodes[editPanel.nodeId];
          if (!node) return null;
          return (
            <NodeEditPanel
              x={editPanel.x}
              y={editPanel.y}
              node={node}
              onChange={(style) => {
                if (!editPanelCheckpointedRef.current) {
                  checkpoint();
                  editPanelCheckpointedRef.current = true;
                }
                setNodeStyle(editPanel.nodeId, style);
              }}
              onClose={() => setEditPanel(null)}
            />
          );
        })()}
      {(() => {
        const editingNode = editingNodeId ? nodes[editingNodeId] : null;
        if (!editingNode || !svgRef.current) return null;

        function commit() {
          const trimmed = editingText.trim();
          if (trimmed && editingNodeId) setNodeLabel(editingNodeId, trimmed);
          setEditingNodeId(null);
        }

        const renderPos = getRenderPosition(editingNode);
        const diameter =
          SIZE_LEVEL_DIAMETER[editingNode.sizeLevel] * nodeSizeScale;
        const renderedDiameter = diameter * zoom;
        const screenX = renderPos.x * zoom + panX;
        const screenY = renderPos.y * zoom + panY;
        const fontSize =
          Math.min(13, Math.max(11, renderedDiameter * 0.3)) * labelSizeScale;
        const svgRect = svgRef.current.getBoundingClientRect();
        const labelCenterX = svgRect.left + screenX;
        const labelCenterY = svgRect.top + screenY + renderedDiameter / 2 + 14;

        // 인풋 너비를 텍스트 내용에 맞게 hug — 좌우 padding(6px*2)+테두리(1px*2) 여유를 더함.
        if (!measureCanvasRef.current)
          measureCanvasRef.current = document.createElement('canvas');
        const textWidth = measureTextWidth(
          measureCanvasRef.current,
          editingText || ' ',
          fontSize,
        );
        const hugWidth = Math.min(220, Math.max(40, textWidth + 16));

        return (
          <input
            autoFocus
            className="node-label-input"
            value={editingText}
            onChange={(e) => setEditingText(e.target.value)}
            onBlur={commit}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditingNodeId(null);
              }
            }}
            style={{
              left: labelCenterX,
              top: labelCenterY,
              width: hugWidth,
              fontSize,
              transform: 'translate(-50%, -50%)',
            }}
          />
        );
      })()}
    </>
  );
}
