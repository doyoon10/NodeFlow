import type { NodeShape } from '../types/roadmap';
import { getShapePolygonPoints } from '../lib/shapePaths';

interface RoadmapNodeShapeProps {
  shape: NodeShape;
  radius: number;
  fill: string;
}

export function RoadmapNodeShape({
  shape,
  radius,
  fill,
}: RoadmapNodeShapeProps) {
  const common = { fill };

  if (shape === 'circle') {
    return <circle r={radius} {...common} />;
  }
  if (shape === 'square') {
    return (
      <rect
        x={-radius}
        y={-radius}
        width={radius * 2}
        height={radius * 2}
        {...common}
      />
    );
  }
  return <polygon points={getShapePolygonPoints(shape, radius) ?? ''} {...common} />;
}
