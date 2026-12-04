# VESPERVALE — Autonomous Three.js Build Brief

You are the sole engineer, art director, and QA lead for a new interactive WebGL website. No human will answer questions, review intermediate work, or rescue you. Work autonomously in the current directory until every acceptance gate below is met.

Your mission: build **VESPERVALE**, a jaw-dropping, production-quality Three.js experience about a living valley caught between day and night. It must feel like a place, not a demo.

---

## 0. Operating rules

- Work only inside the current project directory. Temporary files may go in /tmp.
- Do not spawn subagents, extra hc terminals, or other agents. You own the whole job.
- Do not ask questions. Make a decision, write it down in `DECISIONS.md` if it matters, and proceed.
- Actually run commands. Actually build. Actually serve. Actually screenshot. Actually inspect the screenshots. Actually fix what you see.
- Never claim something works without evidence. Evidence means command output, file names, screenshots, console logs, and scores.
- Keep a calm, deliberate pace. This is a craft task, not a race.
- If you get stuck for more than ~20 minutes on one problem, simplify the effect rather than break the experience, document the compromise, and continue.
- Leave the final preview server running and record its URL in `BUILD_REPORT.md`.

---

## 1. Read first

Before writing code, read these if present:

- `~/.agents/skills/agent-browser/SKILL.md` — how to drive the screenshot/browser loop.
- `~/.agents/skills/three/SKILL.md` — useful Three.js patterns; ignore HyperFrames-only/seek-only advice because this is a normal interactive site.
- The installed `three` package docs or TypeScript definitions when unsure about an API. Check the actual installed version; do not code from memory if a signature is uncertain.

Use the `agent-browser` CLI for browser work. It is installed at `agent-browser`. Use `agent-browser --help` if needed. If its browser binary is missing, run `agent-browser install` and retry. If it still cannot launch, fall back to a small Playwright script (npx playwright) for screenshots, but do not skip visual QA.

---

## 2. Creative brief

**Name:** VESPERVALE  
**Tagline:** *Where the day learns to sleep.*  
**Format:** single-page, full-bleed interactive landscape.

VESPERVALE is a mythic valley at the edge of an old forest. A colossal hollow tree — the **Hollow Tree** — stands on the left bank of a slow, silver river called the **Loom**. Five ranges of mountains recede into atmospheric haze. A flock of birds crosses the sky on an endless loop. The sun and moon share the same arc. At dusk the valley holds its breath; at night the tree's lanterns wake and fireflies rise from the grass.

The emotional register is **quiet, ancient, tactile, and cinematic**. Think an A24 title card, a National Geographic plate, and a Monument Valley diorama. Not a fantasy game HUD. Not a purple-gradient SaaS landing page. Not neon cyberpunk. No glassmorphism cards. No floating dashboard panels.

The opening frame should make a person stop scrolling. The day/night transformation should make them stay.

### Palette

- **Day:** bone white, lichen green, moss, sage, pale gold, river silver.
- **Dusk:** burnt orange, rose, dusty violet, slate blue, ember.
- **Night:** ink blue, deep teal, silver, cold mist, warm lantern amber.
- Avoid oversaturated cyan/magenta. Keep the palette disciplined.

### Composition

- Horizon around 55–60% of the viewport height.
- Hollow Tree slightly left of center; river draws the eye from foreground toward the moon.
- Strong foreground / midground / background separation. Use fog and scale, not clutter.
- The sun/moon should never sit dead center. Put it on a slow arc.
- UI must feel like an editorial overlay etched onto the image, not a game menu.

---

## 3. Scene requirements (all procedural — no external art assets)

Everything must be generated in code. Do not download images, HDRIs, models, textures, or audio. You may use npm packages for code/fonts, but the scene itself is procedural. This keeps the project self-contained and forces authorship.

### 3.1 Sky and atmosphere

- Custom sky dome shader (or a carefully layered gradient + shader dome) with:
  - horizon-to-zenith gradient that changes across day, dusk, and night.
  - sun/moon disc with soft limb, glow, and atmospheric tint.
  - procedural stars that fade in at night, with subtle twinkle.
  - a faint Milky Way band or nebula wash at night (subtle; no noisy mess).
  - drifting procedural clouds (FBM noise) that catch dawn/dusk color.
  - atmospheric perspective; distant layers must lose contrast, not just get darker.
- The sky must respond continuously to a `time` value from 0–24, not only snap between two presets.
- Add a believable moon: crater-like mottling via shader/noise, cool rim light, soft halo.

### 3.2 Sun / moon and light

- A directional light that travels along an arc; color/intensity/angle interpolate through the day.
- Day: warm key from high-left, cool sky fill, crisp but soft shadows.
- Dusk: low amber rim, long shadows, rose fill.
- Night: cool blue key from the moon, low intensity, warm points from lanterns/fireflies.
- Shadows must be enabled but tasteful: PCFSoft, sane bias, 2048 map for the key light. No acne, no giant black blobs.
- Add a subtle hemisphere/ambient fill so night is readable, never pure black.

### 3.3 Mountains

- At least five distinct layers, receding into fog.
- Procedural silhouettes with ridges, not repeating sine waves. Use noise-displaced planes, custom geometry, or shader displacement.
- Each layer gets its own atmospheric tint and silhouette value. The farthest layer should almost dissolve into the sky.
- Add a few hero peaks with snow or bare rock catching the sun/moon.
- Avoid obvious tiling or mirror symmetry.

### 3.4 The Hollow Tree

- A procedural, recursive tree with a thick, twisting trunk and at least three branching levels. It must read as ancient and characterful, not a low-poly lollipop.
- Use merged/instanced geometry for performance. Target a strong silhouette first.
- Add bark-ish shading via vertex color/noise or a procedural material; no image textures.
- Leaves: hundreds of small leaf clusters, instanced, with wind sway in a vertex shader. Color should shift with the light (green by day, ember/amber at dusk, deep teal at night with lantern warmth).
- Hollow: a dark opening in the trunk with a warm interior glow at night, visible from the camera path.
- Lanterns: 7–12 small hanging lanterns with emissive cores and soft bloom. They wake at dusk and pulse gently at night.
- Interaction: clicking/tapping the tree (or a lantern) releases a burst of fireflies and startles the birds. Must be discoverable but not required.

### 3.5 River

- A winding river ribbon through the valley, wide in the foreground and narrowing into the distance.
- Custom water shader with:
  - flowing normals/ripples (time-based, layered).
  - fresnel reflection of sky color.
  - sun/moon glitter path that follows the light direction.
  - subtle foam at the banks and around rocks.
  - depth-based color shift (shallow green-teal to deep ink).
- The river should visually anchor the composition and reflect the day/night state. No flat blue plane.
- Add a few foreground rocks with wet rims and moss.

### 3.6 Birds

- A flock of at least 18 birds, instanced or merged, with visible wing flapping.
- Motion: a slow, looping flight across the valley, with banking and slight V-formation drift. Not a straight line.
- Birds should be small enough to feel distant, with one or two closer passes for scale.
- Their silhouettes must read against the sky. At night they can settle or become sparse.
- Trigger a takeoff burst when the tree is clicked.

### 3.7 Ground and vegetation

- Noise-shaped foreground terrain with a path or clearing that leads the eye.
- Instanced grass/ferns (target 1,500–3,000 instances) with wind sway. Use LOD or density falloff on mobile.
- A few hero rocks, fallen branches, and small flowers for foreground interest.
- Ground colors should shift with the light; avoid a single flat green.
- Add a soft ground mist layer that catches the low sun.

### 3.8 Night life

- Fireflies: 150–300 points, warm amber-green, drifting in lazy noise paths; fade in at dusk, strongest at night.
- Stars + Milky Way; a faint aurora ribbon is optional if it stays tasteful.
- Lantern glow and bloom.
- Moon glitter on the river.
- Distant owl/cricket ambience is optional audio, not required.

### 3.9 Camera and motion

- Orbit-style camera with constrained polar angle and zoom; no going under the ground.
- Slow cinematic idle drift when the user is not interacting.
- A short, elegant intro move on first load / Enter (dolly + slight orbit), skippable by input.
- Subtle parallax and breathing motion. Nothing should feel static, but nothing should jitter.
- Respect `prefers-reduced-motion`: reduce drift and disable the intro dolly.

### 3.10 Post-processing

- Use `EffectComposer` with RenderPass, UnrealBloomPass (restrained), and a final custom grade pass:
  - filmic contrast, gentle teal/amber split-tone, vignette, fine grain.
  - no heavy chromatic aberration; no blurry mess.
- Ensure the composer resizes correctly and the UI stays crisp (render UI in HTML, not in the canvas).
- Add a subtle depth-of-field or tilt-shift only if it does not hurt clarity. Bloom must not wash out the moon or UI.

---

## 4. Interface and interaction

The site must work as a real website, not just a canvas.

### 4.1 Opening veil

- Full-screen title veil over the live scene: VESPERVALE wordmark, tagline, a quiet "ENTER THE VALLEY" control.
- The scene should already be alive behind the veil (slow drift, birds), slightly dimmed.
- Entering fades the veil and starts the intro camera move. Keyboard Enter works.
- After entering, a minimal HUD remains.

### 4.2 Time control (the hero interaction)

- A **Day / Night toggle** that smoothly blends the entire environment over ~2.5–4 seconds. No hard cut.
- A **time scrubber** (0–24h) with ticks at dawn/noon/dusk/midnight. Dragging scrubs the sky, light, water, stars, lanterns, fireflies, and color grade continuously.
- An **auto-cycle** option: a slow ambient cycle (e.g. 4–8 minutes for a full day) that can be paused. Default: paused at a gorgeous late-afternoon time (around 17:40) so the first frame is dramatic.
- Keyboard: `Space` toggles day/night, `←/→` scrubs time, `R` resets camera, `H` hides UI (photo mode), `M` mutes/unmutes if audio exists.
- The control must be usable with mouse, touch, and keyboard. Visible focus states.

### 4.3 Camera controls

- Drag to orbit, wheel/pinch to zoom. Damped, never twitchy.
- Double-click empty space resets to the hero framing.
- On mobile, one-finger orbit and pinch zoom; UI controls must not fight the canvas gestures.

### 4.4 Extra interactions

- Click/tap the Hollow Tree: firefly burst + birds take flight + a soft lantern flare. Cooldown so it cannot be spammed.
- Hover over the tree: cursor changes subtly; a small label can appear once ("the Hollow Tree") and then stay out of the way.
- Photo mode (`H`): hides all HUD, shows a tiny "press H to return" hint that fades.
- Quality control: Auto / High / Low, default Auto. Auto monitors frame time and steps down DPR/particles/bloom if needed. Low must still look intentional.
- Audio: optional procedural ambience (wind, river, distant birds) using Web Audio, muted by default with a clear toggle. No audio files. If audio risks hurting the schedule, skip it and note why; visuals come first.

### 4.5 UI design

- Typography: a characterful display serif (e.g. locally bundled Fraunces/Instrument Serif) plus a mono or grotesk for microcopy. If bundling fonts is a hassle, use refined system stacks (Iowan Old Style, Palatino, Georgia / SF Mono, ui-monospace) — but no default Inter/Roboto look.
- Wordmark top-left, small caps/letterspaced; a tiny status line ("45.2°N · THE LOOM") somewhere quiet.
- Bottom control rail: day/night toggle, time readout, scrubber, auto-cycle, quality, sound. Hairline rules, generous spacing, no rounded cards, no glass blur panels.
- Right side: a slim vertical time dial or arc that doubles as the scrubber on desktop. On mobile, collapse into a bottom sheet that can be tucked away.
- All labels legible over the brightest and darkest parts of the scene. Use text shadows/scrims sparingly.
- The UI must never cover the tree's face or the moon for long. Fade chrome when the user is idle.
- Responsive at 1440×900, 1280×800, 1024×768, 390×844. No overflow, no clipped controls, no tiny tap targets (<44px).
- Accessibility: semantic buttons, aria-labels, keyboard operability, focus-visible rings, reduced-motion support, sufficient contrast.

### 4.6 Debug API (required)

Expose a small, documented API for deterministic QA:

```ts
window.__VESPERVALE__ = {
  ready: Promise<void>,
  setTime(hours: number): void,          // 0–24, updates everything
  setMode(mode: 'day' | 'night' | 'auto'): void,
  setQuality(q: 'auto' | 'high' | 'low'): void,
  setUI(visible: boolean): void,
  resetCamera(): void,
  getState(): {
    time: number;
    mode: string;
    quality: string;
    fps: number;
    drawCalls: number;
    triangles: number;
    ready: boolean;
  };
}
```

It must work after the veil is dismissed (and ideally before). Use it yourself for screenshots and state checks.

---

## 5. Technical bar

- **Stack:** Vite + TypeScript (strict) + Three.js. No React, no UI framework. Plain CSS or CSS modules. npm only.
- **Structure:** keep it modular: `src/main.ts`, `src/scene/`, `src/shaders/`, `src/ui/`, `src/styles/`. Name files clearly. No 3,000-line single file.
- **Renderer:** WebGL2, `ACESFilmicToneMapping`, `SRGBColorSpace`, shadows on, antialias on (or SMAA/FXAA), pixel ratio capped at 2 (1.5 on mobile). Handle resize and visibility change.
- **Performance targets:** fewer than ~120 draw calls, fewer than ~700k triangles, stable 50–60fps on a normal laptop at 1440×900. Use instancing/merging for leaves, grass, birds, stars, fireflies, rocks. Avoid per-frame allocations in the loop.
- **Robustness:** no console errors, no unhandled promise rejections, no WebGL warnings you can fix. Handle context loss gracefully and restore. Clean up listeners and geometries.
- **Build:** `npm run build` must pass, including `tsc --noEmit`. Provide scripts: `dev`, `build`, `preview`.
- **Assets:** zero external art. Fonts may be npm packages or system stacks. No CDN fetches at runtime.
- **Code quality:** typed uniforms, named constants, comments only where they explain non-obvious math or shader tricks. Keep the code readable enough for another engineer to extend.

---

## 6. The mandatory self-verification loop

This is not optional. You are expected to inspect your own work like a hostile art director.

### 6.1 Setup

```bash
npm install
npm run build
```

Start a production preview. Use port 4173 if free; otherwise 4174, then 4180. Record the URL.

```bash
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort > /tmp/vespervale-preview.log 2>&1 &
```

Wait for `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:4173` to return 200.

### 6.2 Screenshot protocol

Use `agent-browser`:

```bash
agent-browser close
agent-browser set viewport 1440 900
agent-browser open http://127.0.0.1:4173
agent-browser wait 1500
agent-browser console
agent-browser errors
agent-browser screenshot screenshots/r1-day-1440.png
agent-browser eval "window.__VESPERVALE__.setTime(18.4)"
agent-browser wait 2500
agent-browser screenshot screenshots/r1-dusk-1440.png
agent-browser eval "window.__VESPERVALE__.setTime(0.7)"
agent-browser wait 2500
agent-browser screenshot screenshots/r1-night-1440.png
```

Then mobile:

```bash
agent-browser set viewport 390 844
agent-browser eval "window.__VESPERVALE__.setTime(17.4)"
agent-browser wait 1500
agent-browser screenshot screenshots/r1-day-390.png
agent-browser eval "window.__VESPERVALE__.setTime(23.2)"
agent-browser wait 2000
agent-browser screenshot screenshots/r1-night-390.png
```

Also capture one closer composition of the tree/river, and one with the opening veil (reload before entering). Use distinct file names per round: `r1-`, `r2-`, etc. Final copies go in `screenshots/final-*`.

Inspect every screenshot with your image-reading ability. If your read tool cannot attach the PNG, use `agent-browser screenshot` and then read the file anyway; do not guess. You may also use `sips`/ImageMagick for dimensions or contact sheets, but visual judgment is required.

### 6.3 Technical checks

Run these every round:

```bash
agent-browser eval "JSON.stringify(window.__VESPERVALE__.getState())"
agent-browser console
agent-browser errors
```

Check:
- canvas is not blank/black; scene is visible at all three times.
- no console errors or page errors.
- draw calls and triangles within budget.
- FPS reported; headless GPU may be slower, so use judgment, but flag anything under ~30.
- no UI overlap or clipping at 1440×900, 1024×768, and 390×844.
- text is legible in day and night.
- day/night transition is smooth (take a mid-transition screenshot at ~50% blend).
- mobile controls are usable and the canvas is not cropped awkwardly.
- WebGL context and resize behave after viewport changes.

### 6.4 Self-reprompt loop

After each round:

1. Write `REVIEW.md` with a score table (0–10) for:
   - composition & art direction
   - world richness & detail
   - day/night transformation
   - life & motion
   - UI/typography & interaction
   - technical performance & robustness
   - mobile/responsive
   - polish & finish
2. Include the exact screenshot file names as evidence.
3. List the top 5 concrete defects you can see, in priority order. Be specific: "the moon is clipped by the mountain at 18:40", not "improve atmosphere".
4. Write `NEXT_PROMPT.md`: a focused directive for the next round, with the fixes, the acceptance criteria, and the screenshots you will take. This is your self-reprompt. Then immediately execute it.
5. Rebuild, re-screenshot, re-score. Do not stop before **3 full rounds**. Continue up to **6 rounds**, stopping early only when every criterion is ≥9 and the average is ≥9.3 with no console errors. If you hit 6 rounds, ship the best version and document remaining limitations honestly.

The first round is expected to be rough. The third round should be beautiful. The final round should be something you would put in a portfolio.

### 6.5 What to look for (be ruthless)

- Is the first frame striking at a glance, or just technically 3D?
- Does the tree feel ancient and authored, or like a procedural placeholder?
- Is the river reflecting the sky and the sun/moon glitter, or just a blue strip?
- Do the mountains have depth, or do they look like flat cutouts?
- Are the birds readable and alive, or invisible specks?
- Is night actually night — deep, quiet, with warm lantern contrast — or just a blue filter?
- Is the UI beautiful, or is it a settings panel?
- Does the page work at 390px wide without feeling like a shrunken desktop?
- Is the transition between day and night a continuous, magical shift or a hard swap?
- Are there any seams, banding, aliasing, clipped shadows, z-fighting, or popping?
- Does the composition hold at all three times of day?

Fix the highest-impact visual problem first. Do not spend a whole round on a micro-detail while the hero frame is weak.

---

## 7. Acceptance gates

The build is done only when all of these are true:

- [ ] `npm install` and `npm run build` pass from a clean checkout (no undeclared deps).
- [ ] `tsc --noEmit` passes.
- [ ] Site loads at 1440×900 with no console/page errors.
- [ ] Opening veil is present and Enter works.
- [ ] Day, dusk, and night screenshots are visually distinct and beautiful.
- [ ] Day/night toggle and time scrubber work continuously.
- [ ] Sun and moon both appear and light the scene appropriately.
- [ ] Hollow Tree, five mountain layers, river, birds, grass/ferns, stars, fireflies, lanterns, and clouds are all visible/working.
- [ ] At least one interaction beyond the time control (tree click burst, camera, photo mode, etc.) works.
- [ ] Mobile 390×844 layout works, with usable controls and no overflow.
- [ ] Debug API works and returns sane values.
- [ ] Performance is within budget; auto quality degrades gracefully.
- [ ] `REVIEW.md`, `BUILD_REPORT.md`, `README.md`, `NEXT_PROMPT.md`, and screenshots exist.
- [ ] Final preview server is running and its URL is recorded.

If a gate cannot be met, document exactly why in `BUILD_REPORT.md` and still ship the best possible version. Never silently skip a gate.

---

## 8. Deliverables

Create and maintain:

- `README.md` — what it is, how to run, controls, architecture, debug API, performance notes.
- `BUILD_REPORT.md` — round-by-round log, commands run, scores, defects fixed, remaining limitations, preview URL and port.
- `REVIEW.md` — latest full critique with score table and screenshot evidence.
- `NEXT_PROMPT.md` — latest self-reprompt directive.
- `DECISIONS.md` — short notes on major creative/technical choices and tradeoffs.
- `screenshots/` — all round screenshots; `final-` copies for the best set.
- A working, production-built site.

---

## 9. Reporting to the parent

Your parent terminal is **[parent]**. When you finish, or if you are truly blocked for more than 20 minutes, report concisely:

```bash
hc send [parent] "VESPERVALE [SUBQ|OPENCODE] DONE. Path: <abs path>. Build: pass/fail. Preview: <url>. Final score: x.x/10. Best screenshots: <names>. Known issues: <one line>."
```

Use `SUBQ` if you are the SubQ Savant run, `OPENCODE` if you are the OpenCode Go run. Send one short status if you are blocked, then keep working. Do not spam the parent.

Now begin. Read the current directory, make a plan, and build something unforgettable.
