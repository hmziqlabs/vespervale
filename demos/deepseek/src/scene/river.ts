import { Group, Mesh } from 'three';
import { buildRiverGeometry } from '../core/landscape';
import { createWaterMaterial } from '../shaders/water';

export interface RiverBuild {
  group: Group;
  mesh: Mesh;
  material: ReturnType<typeof createWaterMaterial>;
  triangles: number;
}

export function buildRiver(): RiverBuild {
  const group = new Group();
  const geometry = buildRiverGeometry(240);
  const material = createWaterMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'the-loom';
  mesh.renderOrder = 1;
  group.add(mesh);
  return { group, mesh, material, triangles: 240 * 2 };
}
