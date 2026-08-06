import type { RoadmapNode } from './roadmap';

/**
 * 서브트리 안의 리프(자식 없는) 노드 수와 그중 완료된 수를 셈 — 직계 자식 수가 아니라
 * 트리 전체에 흩어진 모든 자손 리프 기준이라, 자손이 많은 쪽 하위트리가 그만큼 더 큰 비중을 가짐.
 */
function countLeafProgress(
  nodeId: string,
  nodes: Record<string, RoadmapNode>,
): { completed: number; total: number } {
  const node = nodes[nodeId];
  if (!node) return { completed: 0, total: 0 };
  if (node.childIds.length === 0) return { completed: node.completed ? 1 : 0, total: 1 };

  let completed = 0;
  let total = 0;
  for (const childId of node.childIds) {
    const child = nodes[childId];
    if (!child) continue;
    const sub = countLeafProgress(childId, nodes);
    completed += sub.completed;
    total += sub.total;
  }
  return { completed, total };
}

/**
 * 노드의 진행도(%)를 계산.
 * - 리프 노드(자식이 없는 노드, sizeLevel 무관): completed 토글 값을 0/100으로 반환.
 * - 그 외 노드: 직계 자식이 아니라 하위 트리 전체에 있는 모든 리프 자손 기준으로,
 *   완료된 리프 수 / 전체 리프 수로 계산 (자손이 많은 하위트리일수록 진행도에 더 크게 반영됨).
 */
export function getNodeProgress(
  nodeId: string,
  nodes: Record<string, RoadmapNode>,
): number {
  const { completed, total } = countLeafProgress(nodeId, nodes);
  if (total === 0) return 0;
  return Math.round((completed / total) * 100);
}
