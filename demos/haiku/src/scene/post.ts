import { HalfFloatType, PerspectiveCamera, Scene, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GRADE_FRAG, GRADE_VERT } from '../shaders/grade';

export interface Post {
  readonly bloom: UnrealBloomPass;
  readonly grade: ShaderPass;
  setBloomBase(strength: number): void;
  render(elapsed: number, nightAmount: number): void;
  setSize(cssW: number, cssH: number, pixelRatio: number): void;
}

/**
 * HDR scene -> 4x MSAA target -> bloom -> ACES/sRGB output -> display-space grade.
 * The grade runs last so the vignette and grain sit on the final image.
 */
export function createPost(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): Post {
  // No MSAA on the HDR target: the multisample resolve stalls on ANGLE/Metal. FXAA runs in display space instead.
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.55, 0.96);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uRes: { value: new Vector2(1, 1) },
      uNight: { value: 0 },
    },
    vertexShader: GRADE_VERT,
    fragmentShader: GRADE_FRAG,
  });
  composer.addPass(grade);

  let bloomBase = 0.3;
  return {
    bloom,
    grade,
    setBloomBase(v) {
      bloomBase = v;
    },
    render(elapsed, nightAmount) {
      grade.uniforms.uTime.value = elapsed;
      grade.uniforms.uNight.value = nightAmount;
      // Bloom follows the night: the day sky sits above the bloom threshold, and any bloom veils the Hollow Tree.
      bloom.strength = bloomBase * nightAmount;
      composer.render();
    },
    setSize(cssW, cssH, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      // false: leave canvas CSS alone; the stylesheet sizes it to the viewport.
      renderer.setSize(cssW, cssH, false);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(cssW, cssH);
      (grade.uniforms.uRes.value as Vector2).set(cssW * pixelRatio, cssH * pixelRatio);
      (fxaa.uniforms.resolution!.value as Vector2).set(1 / (cssW * pixelRatio), 1 / (cssH * pixelRatio));
    },
  };
}
