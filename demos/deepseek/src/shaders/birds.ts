import * as THREE from 'three';

export function createBirdMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#1a2024') },
      uFogColor: { value: new THREE.Color('#cca98d') },
      uFogDensity: { value: 0.0052 },
      uOpacity: { value: 1 }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vDepth;
      varying float vWing;
      void main() {
        vec3 p = position;
        float phase = instanceMatrix[3].x * 0.43 + instanceMatrix[3].z * 0.61;
        float flap = sin(uTime * 7.4 + phase * 6.2831) * 0.8 + sin(uTime * 12.1 + phase * 3.0) * 0.12;
        float wing = abs(p.x);
        p.y += wing * flap;
        p.z += wing * flap * 0.22;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vDepth = -mv.z;
        vWing = wing;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uOpacity;
      varying float vDepth;
      varying float vWing;
      void main() {
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
        vec3 color = mix(uColor, uFogColor, fogFactor);
        color += vec3(0.06, 0.07, 0.075) * (1.0 - fogFactor) * smoothstep(0.25, 0.65, vWing);
        gl_FragColor = vec4(color, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false
  });
}
