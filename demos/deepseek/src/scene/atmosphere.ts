import { Group, Mesh, PlaneGeometry } from 'three';
import { createMistMaterial, mistUniforms } from '../shaders/mist';
import type { Palette } from '../core/palette';

export interface AtmosphereBuild {
  group: Group;
  materials: ReturnType<typeof createMistMaterial>[];
}

export function buildAtmosphere(): AtmosphereBuild {
  const group = new Group();
  const materials: ReturnType<typeof createMistMaterial>[] = [];
  const layers = [
    { y: 0.8, w: 240, d: 200, opacity: 0.22, drift: 0 },
    { y: 2.6, w: 260, d: 220, opacity: 0.14, drift: 0.35 },
    { y: 4.8, w: 280, d: 240, opacity: 0.09, drift: 0.7 }
  ];
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const material = createMistMaterial();
    material.uniforms.uOpacity.value = layer.opacity;
    material.uniforms.uDrift.value = layer.drift;
    const mesh = new Mesh(new PlaneGeometry(layer.w, layer.d), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, layer.y, -48 - i * 8);
    mesh.renderOrder = 4;
    mesh.name = 'ground-mist-' + i;
    group.add(mesh);
    materials.push(material);
  }
  return { group, materials };
}

export function paintAtmosphere(atmosphere: AtmosphereBuild, palette: Palette): void {
  for (let i = 0; i < atmosphere.materials.length; i++) {
    const material = atmosphere.materials[i];
    material.uniforms.uColor.value.copy(palette.haze).lerp(palette.horizon, 0.35);
  }
}

export function updateAtmosphere(atmosphere: AtmosphereBuild, elapsed: number): void {
  for (let i = 0; i < atmosphere.materials.length; i++) {
    atmosphere.materials[i].uniforms.uTime.value = elapsed;
  }
}
export { mistUniforms };
