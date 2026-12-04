import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Camera, Color, Mesh, Points, ShaderMaterial, SphereGeometry } from 'three';
import { AtmosphereUniforms } from './atmosphere';
import { EnvState } from './environment';
import { skyFragment, skyVertex } from '../shaders/sky.glsl';
import { rng } from './util';

const DOME_RADIUS = 900;

/** Sky dome (gradient, sun, moon, Milky Way, clouds) plus a twinkling star field. */
export class Sky {
  readonly dome: Mesh;
  readonly stars: Points;
  private readonly domeMat: ShaderMaterial;
  private readonly starMat: ShaderMaterial;

  constructor(atmo: AtmosphereUniforms, pixelRatio: number) {
    this.domeMat = new ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: BackSide,
      depthWrite: false,
      uniforms: {
        ...atmo,
        uStarAmt: { value: 0 },
        uCloudLit: { value: new Color() },
        uCloudShade: { value: new Color() },
      },
    });
    this.dome = new Mesh(new SphereGeometry(DOME_RADIUS, 48, 24), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;

    // ---- stars
    const N = 2600;
    const r = rng(77);
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const phase = new Float32Array(N);
    const tint = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = r();
      const v = r();
      const th = u * Math.PI * 2;
      const y = Math.pow(v, 0.8); // bias toward the horizon band the camera actually sees
      const rad = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(th) * rad * DOME_RADIUS * 0.96;
      pos[i * 3 + 1] = y * DOME_RADIUS * 0.96;
      pos[i * 3 + 2] = Math.sin(th) * rad * DOME_RADIUS * 0.96;
      const mag = Math.pow(r(), 5);
      size[i] = 1.1 + mag * 3.2;
      phase[i] = r() * 6.283;
      const warm = r();
      tint[i * 3] = 0.8 + warm * 0.2;
      tint[i * 3 + 1] = 0.86 + (1 - warm) * 0.08;
      tint[i * 3 + 2] = 1.0 - warm * 0.12;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    g.setAttribute('aPhase', new BufferAttribute(phase, 1));
    g.setAttribute('aTint', new BufferAttribute(tint, 3));
    this.starMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: atmo.uTime, uStarAmt: { value: 0 }, uPx: { value: pixelRatio } },
      vertexShader: /* glsl */ `
        attribute float aSize; attribute float aPhase; attribute vec3 aTint;
        uniform float uTime; uniform float uPx;
        varying float vA; varying vec3 vC;
        void main(){
          float tw = 0.72 + 0.28 * sin(uTime * (1.1 + aPhase * 0.35) + aPhase * 9.0);
          vA = tw * smoothstep(0.02, 0.22, position.y / ${DOME_RADIUS}.0);
          vC = aTint;
          gl_PointSize = aSize * uPx * (0.8 + 0.2 * tw);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uStarAmt; varying float vA; varying vec3 vC;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(d));
          gl_FragColor = vec4(vC * a * a * vA * uStarAmt * 1.15, 1.0);
        }`,
    });
    this.stars = new Points(g, this.starMat);
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
  }

  setPixelRatio(px: number): void {
    this.starMat.uniforms.uPx.value = px;
  }

  update(env: EnvState, camera: Camera): void {
    this.dome.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.domeMat.uniforms.uStarAmt.value = env.stars;
    this.starMat.uniforms.uStarAmt.value = env.stars;
    this.domeMat.uniforms.uCloudLit.value.copy(env.cloudLit);
    this.domeMat.uniforms.uCloudShade.value.copy(env.cloudShade);
  }
}
