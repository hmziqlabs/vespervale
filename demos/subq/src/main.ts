import './styles.css';
import * as THREE from 'three';
import { Environment } from './environment';
import { createSky } from './scene/sky';
import { createMountains } from './scene/mountains';
import { createTree } from './scene/tree';
import { createRiver } from './scene/river';
import { createBirds } from './scene/birds';
import { createFlora } from './scene/flora';
import { createCameraRig } from './camera';
import { createPost } from './post';

type Quality = 'low' | 'high';
type Mode = 'day' | 'night';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const veil = document.getElementById('veil') as HTMLElement;
const enterBtn = document.getElementById('enter') as HTMLButtonElement;
const hud = document.getElementById('hud') as HTMLElement;
const loading = document.getElementById('loading') as HTMLElement;
const clockEl = document.getElementById('clock') as HTMLElement;
const phaseEl = document.getElementById('phase') as HTMLElement;
const dialThumb = document.getElementById('dialThumb') as HTMLElement;
const dialTicks = document.getElementById('dialTicks') as HTMLElement;
const timeRange = document.getElementById('timeRange') as HTMLInputElement;
const timeValue = document.getElementById('timeValue') as HTMLElement;
const modeToggle = document.getElementById('modeToggle') as HTMLButtonElement;
const autoToggle = document.getElementById('autoToggle') as HTMLButtonElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.info.autoReset = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a0f19, 0.0034);

const rig = createCameraRig(canvas);
const camera = rig.camera;

const env = new Environment();
const sky = createSky();
const mountains = createMountains();
const tree = createTree();
tree.group.position.set(-8.5, 0, -6);
tree.group.scale.setScalar(0.9);
const river = createRiver();
const birds = createBirds();
const flora = createFlora();

scene.add(sky.mesh, mountains.group, tree.group, river.mesh, birds.mesh, flora.group);

const sunLight = new THREE.DirectionalLight(0xffe2b8, 2.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 220;
sunLight.shadow.camera.left = -34;
sunLight.shadow.camera.right = 34;
sunLight.shadow.camera.top = 40;
sunLight.shadow.camera.bottom = -20;
sunLight.shadow.bias = -0.0008;
scene.add(sunLight);
scene.add(sunLight.target);

const hemi = new THREE.HemisphereLight(0x8899bb, 0x1a1a12, 0.7);
scene.add(hemi);

const post = createPost(renderer, scene, camera);

// ---------- state ----------
let hour = 17.4;
let auto = false;
let mode: Mode = 'night';
let quality: Quality = window.innerWidth < 760 ? 'low' : 'high';
let uiVisible = true;
let blend: { from: number; delta: number; t: number; dur: number } | null = null;
let elapsed = 0;
let uiAccum = 0;

// URL-driven capture states: ?hour=19.4&veil=0&ui=0
const params = new URLSearchParams(window.location.search);
if (params.has('hour')) {
  const h = parseFloat(params.get('hour') ?? '');
  if (Number.isFinite(h)) hour = ((h % 24) + 24) % 24;
}
if (params.get('veil') === '0') {
  veil.dataset.gone = 'true';
  hud.dataset.show = 'true';
}
if (params.get('ui') === '0') hud.style.display = 'none';

const timeValueLabel = () => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;

function applyQuality() {
  const dpr = quality === 'high' ? Math.min(window.devicePixelRatio, 1.75) : 1;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  post.setSize(window.innerWidth, window.innerHeight, dpr);
  post.setQuality(quality);
  renderer.shadowMap.enabled = quality === 'high';
}

function setHour(h: number) {
  hour = ((h % 24) + 24) % 24;
  blend = null;
}

function setMode(m: Mode) {
  mode = m;
  const target = m === 'day' ? 12.5 : 22.5;
  const delta = (((target - hour + 12) % 24) + 24) % 24 - 12;
  blend = { from: hour, delta, t: 0, dur: 3 };
  auto = false;
}

function toggleMode() {
  setMode(mode === 'day' ? 'night' : 'day');
}

function resetCamera() {
  rig.reset();
}

function setUI(visible: boolean) {
  uiVisible = visible;
  hud.dataset.hidden = visible ? 'false' : 'true';
  hud.dataset.show = 'true';
}

function syncControls() {
  clockEl.textContent = env.clock();
  phaseEl.textContent = env.phaseName();
  timeValue.textContent = timeValueLabel();
  timeRange.value = String(hour);
  dialThumb.style.top = `${(hour / 24) * 100}%`;
  modeToggle.setAttribute('aria-pressed', String(mode === 'day'));
  autoToggle.setAttribute('aria-pressed', String(auto));
}

// ticks on the vertical dial
for (let i = 0; i <= 24; i++) {
  const s = document.createElement('span');
  s.style.top = `${(i / 24) * 100}%`;
  if (i % 6 === 0) s.className = 'major';
  dialTicks.appendChild(s);
}

// ---------- interaction ----------
enterBtn.addEventListener('click', () => {
  veil.dataset.gone = 'true';
  hud.dataset.show = 'true';
});

modeToggle.addEventListener('click', toggleMode);
autoToggle.addEventListener('click', () => {
  auto = !auto;
  blend = null;
  syncControls();
});

timeRange.addEventListener('input', () => {
  setHour(parseFloat(timeRange.value));
  auto = false;
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  switch (e.key.toLowerCase()) {
    case ' ':
      e.preventDefault();
      setMode(mode === 'day' ? 'night' : 'day');
      syncControls();
      break;
    case 'a':
      auto = !auto;
      syncControls();
      break;
    case 'enter':
      if (uiVisible) setUI(true);
      break;
    case 'arrowleft':
    case 'arrowdown':
      setHour(hour - (e.shiftKey ? 1 : 0.25));
      auto = false;
      break;
    case 'arrowright':
    case 'arrowup':
      setHour(hour + (e.shiftKey ? 1 : 0.25));
      auto = false;
      break;
    case 'r':
      resetCamera();
      break;
    case 'h':
      setUI(!uiVisible);
      break;
    case 'd':
      toggleMode();
      break;
    case 'a':
      auto = !auto;
      blend = null;
      break;
  }
  syncControls();
});

const raycaster = new THREE.Raycaster();
rig.onTap((ndc) => {
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(tree.collider, false);
  if (hits.length) {
    tree.burst();
    birds.takeOff();
    flora.burst();
  }
});

function fitFov() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.fov = aspect < 1 ? Math.min(72, 42 / Math.max(aspect, 0.5)) : 42;
  camera.updateProjectionMatrix();
}
fitFov();

renderer.domElement.addEventListener('dblclick', () => resetCamera());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitFov();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio());
});

// ---------- debug API ----------
declare global {
  interface Window {
    __VESPERVALE__: {
      ready: boolean;
      setTime: (h: number) => void;
      setMode: (m: Mode) => void;
      setQuality: (q: Quality) => void;
      setUI: (v: boolean) => void;
      resetCamera: () => void;
      getState: () => Record<string, unknown>;
    };
  }
}

window.__VESPERVALE__ = {
  ready: false,
  setTime: (h) => { setHour(h); syncControls(); },
  setMode: (m) => { setMode(m); syncControls(); },
  setQuality: (q) => { quality = q; applyQuality(); },
  setUI: (v) => setUI(v),
  resetCamera,
  getState: () => ({
    time: Math.round(hour * 100) / 100,
    mode,
    quality,
    fps: Math.round(fps),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    ready: window.__VESPERVALE__.ready,
    auto,
    ui: uiVisible,
    clock: env.clock(),
    phase: env.phaseName(),
  }),
};

// ---------- loop ----------
let started = false;
let lastT = performance.now();
let fps = 60;

function frame() {
  requestAnimationFrame(frame);
  renderer.info.reset();
  const nowT = performance.now();
  const dt = Math.min((nowT - lastT) / 1000, 0.05);
  lastT = nowT;
  if (dt > 0) fps = fps * 0.92 + (1 / dt) * 0.08;
  elapsed += dt;

  if (blend) {
    blend.t += dt;
    const k = Math.min(1, blend.t / blend.dur);
    const ease = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    hour = (((blend.from + blend.delta * ease) % 24) + 24) % 24;
    if (k >= 1) blend = null;
  } else if (auto) {
    hour = (hour + dt * 0.3) % 24;
  }

  env.setHour(hour);
  env.update(dt);
  const dayNow = env.dayFactor > 0.45 ? '1' : '0';
  if (document.body.dataset.day !== dayNow) document.body.dataset.day = dayNow;

  // sky
  sky.mesh.position.copy(camera.position);
  const su = sky.uniforms;
  su.uSunDir.value.copy(env.sunDir);
  su.uMoonDir.value.copy(env.moonDir);
  su.uTop.value.copy(env.colors.skyTop);
  su.uHorizon.value.copy(env.colors.skyHorizon);
  su.uGlow.value.copy(env.colors.skyGlow);
  su.uSunColor.value.copy(env.colors.sun);
  su.uMoonColor.value.copy(env.colors.moon);
  su.uDay.value = env.dayFactor;
  su.uStar.value = 0.65 + (1 - env.dayFactor) * 0.6;
  su.uTime.value = elapsed;

  // fog
  (scene.fog as THREE.FogExp2).color.copy(env.colors.fog);

  // lights
  const sunUp = Math.max(0, env.sunElevation);
  const moonUp = Math.max(0, env.moonElevation);
  const useSun = env.sunElevation > -0.02;
  const dir = useSun ? env.sunDir : env.moonDir;
  sunLight.position.copy(dir).multiplyScalar(90);
  sunLight.target.position.set(0, 4, -6);
  if (useSun) {
    sunLight.color.copy(env.colors.sun);
    sunLight.intensity = 0.5 + Math.pow(sunUp, 0.6) * 3.0;
  } else {
    sunLight.color.copy(env.colors.moon);
    sunLight.intensity = 0.65 + Math.pow(moonUp, 0.5) * 1.35;
  }
  hemi.color.copy(env.colors.skyHorizon).lerp(env.colors.moon, 0.28);
  hemi.groundColor.copy(env.colors.ground);
  hemi.intensity = 0.9 + env.dayFactor * 0.75;

  mountains.update(env);
  tree.update(env, elapsed);
  river.update(env, elapsed);
  birds.update(env, elapsed, dt);
  flora.update(env, elapsed);
  post.update(env, elapsed);

  rig.update(dt, elapsed);
  post.render();

  uiAccum += dt;
  if (uiAccum > 0.12) {
    uiAccum = 0;
    syncControls();
  }

  if (!started) {
    started = true;
    loading.dataset.gone = 'true';
    window.__VESPERVALE__.ready = true;
  }
}

applyQuality();
syncControls();
frame();
