import type { NodeShape } from '../types/roadmap';

function regularPolygonPoints(sides: number, r: number, rotationDeg = -90): string {
  const rotation = (rotationDeg * Math.PI) / 180;
  const points: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotation + (i * 2 * Math.PI) / sides;
    points.push(`${r * Math.cos(angle)},${r * Math.sin(angle)}`);
  }
  return points.join(' ');
}

function starPoints(r: number, innerRatio = 0.45, spikes = 5): string {
  const rotation = -Math.PI / 2;
  const points: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? r : r * innerRatio;
    const angle = rotation + (i * Math.PI) / spikes;
    points.push(`${radius * Math.cos(angle)},${radius * Math.sin(angle)}`);
  }
  return points.join(' ');
}

/** 파라메트릭 하트 곡선 (x=16sin^3t 계열)을 다각형 근사로 변환. */
function heartPoints(r: number, segments = 48): string {
  const scale = r / 17;
  const points: string[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    points.push(`${x * scale},${y * scale}`);
  }
  return points.join(' ');
}

/** circle/square는 각각 <circle>/<rect>로 직접 그리므로 null 반환. 그 외는 polygon points. */
export function getShapePolygonPoints(shape: NodeShape, r: number): string | null {
  switch (shape) {
    case 'triangle':
      return regularPolygonPoints(3, r);
    case 'pentagon':
      return regularPolygonPoints(5, r);
    case 'star':
      return starPoints(r);
    case 'heart':
      return heartPoints(r);
    default:
      return null;
  }
}
