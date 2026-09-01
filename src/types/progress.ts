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
 *
 * 노드 하나씩 부를 때마다 그 하위 트리 전체를 처음부터 다시 훑는다 — 렌더링마다 노드 수만큼
 * 반복 호출하면(특히 애니메이션 중이라 매 프레임 재렌더링될 때) 트리가 크면(1000개 안팎)
 * 눈에 띄게 느려진다. 여러 노드를 한 번에 계산해야 한다면 computeAllNodeProgress를 대신 써서
 * 트리 전체를 한 번만(자식 결과를 재사용하며) 훑도록 하는 게 좋다.
 */
export function getNodeProgress(
  nodeId: string,
  nodes: Record<string, RoadmapNode>,
): number {
  const { completed, total } = countLeafProgress(nodeId, nodes);
  if (total === 0) return 0;
  return Math.round((completed / total) * 100);
}

/**
 * 모든 노드의 진행도(%)를 한 번에 계산 — 자식의 leaf 집계 결과를 부모가 재사용하는 상향식(post
 * order) 한 번의 순회로 끝내서, 노드마다 getNodeProgress를 따로 부를 때 생기는(자손이 겹치는
 * 노드끼리 같은 하위 트리를 몇 번이고 다시 훑는) 중복 계산을 없앤다. 렌더링 매 프레임(애니메이션
 * 중 등) 모든 노드의 진행도가 필요할 때는 이 함수를 useMemo로 감싸 nodes가 바뀔 때만 다시
 * 계산하는 식으로 쓴다.
 */
export function computeAllNodeProgress(
  nodes: Record<string, RoadmapNode>,
): Record<string, number> {
  const progress: Record<string, number> = {};
  const leafStats: Record<string, { completed: number; total: number }> = {};

  function visit(nodeId: string): { completed: number; total: number } {
    const cached = leafStats[nodeId];
    if (cached) return cached;

    const node = nodes[nodeId];
    if (!node) return { completed: 0, total: 0 };

    let stats: { completed: number; total: number };
    if (node.childIds.length === 0) {
      stats = { completed: node.completed ? 1 : 0, total: 1 };
    } else {
      let completed = 0;
      let total = 0;
      for (const childId of node.childIds) {
        const sub = visit(childId);
        completed += sub.completed;
        total += sub.total;
      }
      stats = { completed, total };
    }

    leafStats[nodeId] = stats;
    progress[nodeId] =
      stats.total === 0 ? 0 : Math.round((stats.completed / stats.total) * 100);
    return stats;
  }

  for (const id of Object.keys(nodes)) visit(id);
  return progress;
}
