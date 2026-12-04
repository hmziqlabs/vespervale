import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Environment } from './environment';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.9 },
    uGrain: { value: 0.022 },
    uTint: { value: new THREE.Color(0xffffff) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform vec3 uTint;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;

      // restrained filmic grade: cool shadows, warm highlights
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 shadow = vec3(0.86, 0.92, 1.08);
      vec3 high = vec3(1.06, 1.01, 0.94);
      c *= mix(shadow, high, smoothstep(0.15, 0.75, luma));
      c = mix(c, c * uTint, 0.4);
      c = c * 1.04 + vec3(0.008, 0.009, 0.012);
      c = pow(max(c, 0.0), vec3(1.01, 1.0, 0.985));

      // vignette
      vec2 p = vUv - 0.5;
      p.x *= 1.12;
      float v = 1.0 - smoothstep(0.22, 0.9, length(p));
      c *= mix(1.0, v, uVignette);

      // grain
      float n = hash(vUv * vec2(1024.0, 768.0) + fract(uTime) * 91.7);
      c += (n - 0.5) * uGrain;

      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

export interface Post {
  composer: EffectComposer;
  render: () => void;
  setSize: (w: number, h: number, dpr: number) => void;
  update: (env: Environment, time: number) => void;
  setQuality: (q: 'low' | 'high') => void;
}

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Post {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.34, 0.7, 0.86);
  composer.addPass(bloom);

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  return {
    composer,
    render: () => composer.render(),
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    },
    update(env, time) {
      grade.uniforms.uTime.value = time;
      const night = 1 - env.dayFactor;
      grade.uniforms.uTint.value.copy(env.colors.skyHorizon).lerp(new THREE.Color(0xffffff), 0.6);
      grade.uniforms.uGrain.value = 0.012 + night * 0.01;
      bloom.strength = 0.26 + night * 0.22;
    },
    setQuality(q) {
      bloom.enabled = q === 'high';
    },
  };
}
