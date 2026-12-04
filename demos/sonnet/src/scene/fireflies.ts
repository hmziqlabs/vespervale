import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, Vector3 } from 'three';
import { AtmosphereUniforms } from './atmosphere';
import { EnvState } from './environment';
import { TREE_POS, riverHalfWidth, riverX, terrainHeight } from './layout';
import { lerp, rng } from './util';

export const FIREFLY_MAX = 260;

export class Fireflies {
  readonly points: Points;
  private readonly mat: ShaderMaterial;
  private burstT = -1;

  constructor(atmo: AtmosphereUniforms, pixelRatio: number) {
    const r = rng(2718);
    const home = new Float32Array(FIREFLY_MAX * 3);
    const seed = new Float32Array(FIREFLY_MAX * 4);
    const burst = new Float32Array(FIREFLY_MAX * 3);
    for (let i = 0; i < FIREFLY_MAX; i++) {
      // most gather around the tree, the grass and the river bank
      let x: number;
      let z: number;
      if (r() < 0.45) {
        const a = r() * 6.28;
        const rad = 3 + r() * 14;
        x = TREE_POS.x + Math.cos(a) * rad * 1.3;
        z = TREE_POS.z + Math.sin(a) * rad;
      } else {
        z = lerp(40, -40, Math.pow(r(), 0.8));
        const side = r() < 0.55 ? -1 : 1;
        x = riverX(z) + side * (riverHalfWidth(z) * 1.2 + r() * 14);
      }
      const y = Math.max(terrainHeight(x, z), 0) + 0.6 + r() * 4.2 * (r() < 0.2 ? 2 : 1);
      home.set([x, y, z], i * 3);
      seed.set([r() * 6.28, 0.35 + r() * 0.6, 0.6 + r() * 1.2, r()], i * 4);
      const d = new Vector3(r() - 0.5, r() - 0.2, r() - 0.5).normalize();
      burst.set([d.x, d.y, d.z], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(home, 3));
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 4));
    g.setAttribute('aBurst', new Float32BufferAttribute(burst, 3));
    this.mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: atmo.uTime,
        uAmt: { value: 0 },
        uBurst: { value: -1 },
        uOrigin: { value: new Vector3() },
        uPx: { value: pixelRatio },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; attribute vec3 aBurst;
        uniform float uTime, uAmt, uBurst, uPx; uniform vec3 uOrigin;
        varying float vGlow; varying float vHue;
        void main(){
          float t = uTime * aSeed.y;
          vec3 p = position + vec3(sin(t + aSeed.x) * 1.6 + sin(t * 2.3 + aSeed.x * 3.0) * 0.5, sin(t * 0.7 + aSeed.x * 2.0) * 0.8, cos(t * 0.83 + aSeed.x * 3.0) * 1.6);
          float vis = smoothstep(aSeed.w * 0.85, aSeed.w * 0.85 + 0.25, uAmt);
          float bv = 0.0;
          if (uBurst >= 0.0){
            float e = smoothstep(0.0, 0.5, uBurst);
            vec3 o = uOrigin + aBurst * (0.5 + 1.5 * (1.0 - e)) + vec3(0.0, sin(uBurst * 6.0 + aSeed.x) * 0.4, 0.0);
            p = mix(o, p, e);
            p.y += sin(uBurst * 3.14159) * 2.4 * (1.0 - e);
            bv = smoothstep(0.0, 0.06, uBurst) * (1.0 - smoothstep(0.6, 1.0, uBurst));
          }
          vGlow = max(vis, bv) * (0.55 + 0.45 * sin(uTime * (1.4 + aSeed.y) + aSeed.x * 5.0));
          vHue = aSeed.w;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSeed.z * 38.0 * uPx / -mv.z, 1.5, 28.0 * uPx);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vGlow; varying float vHue;
        void main(){
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = pow(max(1.0 - r, 0.0), 2.2) + 0.55 * pow(max(1.0 - r * 3.0, 0.0), 2.0);
          vec3 c = mix(vec3(1.0, 0.72, 0.22), vec3(0.78, 1.0, 0.38), vHue);
          gl_FragColor = vec4(c * a * vGlow * 2.2, 1.0);
        }`,
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  setPixelRatio(px: number): void {
    this.mat.uniforms.uPx.value = px;
  }
  setCount(n: number): void {
    this.points.geometry.setDrawRange(0, n);
  }
  burst(origin: Vector3): void {
    this.burstT = 0;
    this.mat.uniforms.uOrigin.value.copy(origin);
  }
  update(dt: number, env: EnvState): void {
    this.mat.uniforms.uAmt.value = env.fireflies;
    if (this.burstT >= 0) {
      this.burstT += dt / 7;
      if (this.burstT > 1) this.burstT = -1;
    }
    this.mat.uniforms.uBurst.value = this.burstT;
  }
}
