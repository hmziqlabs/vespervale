import * as THREE from 'three';

export function createLanternGlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#ffb35f') },
      uOpacity: { value: 1 },
      uPixelRatio: { value: 1 }
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float flicker = 0.82 + 0.18 * sin(uTime * 1.9 + aPhase * 6.2831) + 0.06 * sin(uTime * 5.7 + aPhase * 11.0);
        gl_PointSize = aSize * uPixelRatio * (100.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
        vFade = flicker;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float soft = pow(max(1.0 - d, 0.0), 2.6);
        float core = pow(max(1.0 - d, 0.0), 16.0) * 0.6;
        vec3 color = uColor * (soft + core);
        gl_FragColor = vec4(color * vFade * uOpacity, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
}

export function createFireflyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 }
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      attribute float aHue;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFade;
      varying float vHue;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.19 + aPhase * 6.2831) * 1.5;
        p.z += cos(uTime * 0.14 + aPhase * 4.7) * 1.1;
        p.y += sin(uTime * 0.31 + aPhase * 9.1) * 0.38;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(1.0, -mv.z);
        gl_PointSize = aSize * uPixelRatio * (330.0 / d);
        gl_Position = projectionMatrix * mv;
        float blink = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.1 + aPhase * 1.6) + aPhase * 20.0), 2.0);
        vFade = blink;
        vHue = aHue;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vFade;
      varying float vHue;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float soft = pow(max(1.0 - d, 0.0), 3.2);
        float core = pow(max(1.0 - d, 0.0), 12.0) * 0.7;
        vec3 warm = vec3(1.0, 0.63, 0.24);
        vec3 green = vec3(0.68, 0.86, 0.42);
        vec3 color = mix(warm, green, vHue) * (soft + core);
        gl_FragColor = vec4(color * vFade * uOpacity * 1.6, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
}

export function createBurstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 }
    },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = max(1.0, -mv.z);
        gl_PointSize = uPixelRatio * (220.0 / d) * 1.35;
        gl_Position = projectionMatrix * mv;
        vFade = 1.0;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float a = pow(max(1.0 - d, 0.0), 2.0);
        gl_FragColor = vec4(vec3(1.0, 0.7, 0.28) * a * uOpacity * 2.4, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
}
