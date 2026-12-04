import { HalfFloatType, Vector2, WebGLRenderer, WebGLRenderTarget, Scene, Camera } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Color } from 'three';
import { EnvState } from './environment';

const GradeShader = {
  name: 'VespervaleGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uShadow: { value: new Color(0x1f4a5a) },
    uHigh: { value: new Color(0xffc890) },
    uSat: { value: 1 },
    uContrast: { value: 0.28 },
    uVig: { value: 0.42 },
    uGrain: { value: 0.035 },
    uAspect: { value: 1.6 },
    uRes: { value: new Vector2(1440, 900) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uSat, uContrast, uVig, uGrain, uAspect;
    uniform vec3 uShadow, uHigh; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;           // already tone-mapped, display-referred
      // gentle filmic S-curve
      vec3 s = c * c * (3.0 - 2.0 * c);
      c = mix(c, s, uContrast);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      // teal shadows / amber highlights
      float sh = pow(1.0 - clamp(l * 1.6, 0.0, 1.0), 2.0);
      float hi = smoothstep(0.35, 1.0, l);
      c = mix(c, c * (0.82 + uShadow * 1.4), sh * 0.38);
      c = mix(c, c * (0.82 + uHigh * 0.34), hi * 0.5);
      // vignette
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      float v = smoothstep(0.38, 1.12, length(q));
      c *= 1.0 - uVig * v * v;
      // fine grain, strongest in the mids
      float n = hash(vUv * uRes + fract(uTime * 7.13) * 91.0) - 0.5;
      c += n * uGrain * (1.0 - abs(l - 0.5));
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

/** Render -> bloom -> filmic tone map/sRGB -> custom grade. UI stays in HTML so it is never filtered. */
export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly target: WebGLRenderTarget;
  private bloomOn = true;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, w: number, h: number, pixelRatio: number) {
    this.target = new WebGLRenderTarget(w * pixelRatio, h * pixelRatio, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new Vector2(w, h), 0.4, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.grade.uniforms.uAspect.value = w / h;
    this.grade.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
  }

  setBloom(on: boolean): void {
    this.bloomOn = on;
    this.bloom.enabled = on;
  }

  update(env: EnvState, time: number): void {
    const u = this.grade.uniforms;
    u.uTime.value = time;
    (u.uShadow.value as Color).copy(env.shadow);
    (u.uHigh.value as Color).copy(env.high);
    u.uSat.value = env.sat;
    u.uVig.value = 0.34 + 0.2 * env.night;
    u.uGrain.value = 0.03 + 0.02 * env.night;
    this.bloom.strength = this.bloomOn ? 0.3 + 0.3 * env.night + 0.1 * env.twilight : 0;
  }

  render(dt: number): void {
    this.composer.render(dt);
  }
}
