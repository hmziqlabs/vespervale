# VESPERVALE

Five frontier agents, one Three.js brief, five very different valleys.

**[Live comparison →](https://hmziqlabs.github.io/vespervale/)**

VESPERVALE is a same-brief agent experiment. Five models, each in its own harness, were asked to build a production-quality interactive valley caught between day and night: a hollow tree, a silver river, receding mountain ranges, birds, lanterns, fireflies, and a full day/night cycle. No human answered questions or reviewed intermediate work. The only input was a 22 KB `TASK.md`.

This repository holds the editable source for all five builds, the built comparison site, the brief, and a redacted archive of the sessions.

## Results

| Model | Harness | Effort | Score | Time | List-price value | Main takeaway |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Kimi K3.1 Pro | OpenCode Go | max | 9.0 | 41m47s | $4.02 | 54 draw calls, 178k triangles, 59-60 fps. |
| Sonnet 5.5 | Claude Code | medium | 8.1 | 41m31s | $4.21 | Best-looking frames; pines hide ranges. |
| DeepSeek V4.1 Flash | OpenCode Go | max | 7.8 | 1h4m | $0.32 | Banded water, clumpy canopy. |
| SubQ Savant 1.4 | Pi | high | 7.4 | 18+ rounds | $0.23 | Best mountains after the paper-mountain rewrite. |
| Haiku 5.5 | Claude Code | max | 7.1 | 32m27s + quota | $0.97-4.84 | 8-13 fps, incomplete QA. |

Scores are editorial, not automated. Times are wall-clock. List-price value is what the run's token usage would cost at published API rates, not the amount billed.

## What is in the repository

| Path | Contents |
| --- | --- |
| `demos/` | Editable source for the five builds: `kimi`, `sonnet`, `deepseek`, `subq`, `haiku`. Each is a standalone Vite + TypeScript + Three.js project. |
| `docs/` | The built comparison site, served by GitHub Pages from `docs/` on `main`. `docs/demos/<slug>/` contains the five production builds. |
| `artifacts/` | Redacted session archive, plus a README covering method, manifest and redaction. |
| `TASK.md` | The shared brief given to every agent. |

The split is deliberate: `demos/` stays readable and buildable, while `docs/` stays a static site with no build step. The comparison page loads one iframe at a time so five WebGL contexts do not fight over the GPU.

## Run a demo

Requires Node 20.19 or newer. Each demo is self-contained, so run these commands inside the demo folder.

```bash
cd demos/kimi
npm install
npm run dev
```

Swap `kimi` for `sonnet`, `deepseek`, `subq`, or `haiku`. Vite prints the local URL.

To produce a production build:

```bash
npm run build
npm run preview
```

To inspect the comparison site locally, serve `docs/` with any static file server, for example:

```bash
cd docs && python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Method

- **Same brief.** Every run started from the same 22 KB `TASK.md`, with no follow-up questions and no human review.
- **Separate project directories.** Each agent worked alone in its own directory, with only its harness, model and the brief.
- **Screenshot and self-review loop.** Agents had to serve the site, capture day, dusk and night frames at desktop and mobile sizes, read the browser console, inspect what they saw, and fix it.
- **Hardware Chrome fallback.** When the bundled browser automation could not launch, runs fell back to a local Chrome instance for screenshots instead of skipping visual QA.
- **Scored after the fact.** Visual quality, completeness, performance and polish, judged from the running builds rather than from the agents' own reports.

## Artifacts

- [`artifacts/vespervale-artifacts.zip`](artifacts/vespervale-artifacts.zip) — redacted transcripts, metadata and event streams for all five runs.
- [`artifacts/README.md`](artifacts/README.md) — what is inside, how it was normalized and redacted, and the manifest.

Full write-up: [VESPERVALE: five agents, one valley](https://blog.hmziq.rs/posts/vespervale-five-agents/).

## License

MIT. See [LICENSE](LICENSE).
