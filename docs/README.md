# VESPERVALE comparison site

Static, no build step. This folder is served by GitHub Pages from the `docs/` directory on `main`.

- `index.html` is the comparison page. It loads one demo iframe at a time.
- `demos/kimi`, `demos/sonnet`, `demos/deepseek`, `demos/subq`, `demos/haiku` are the five production builds.
- Buttons switch the iframe. "Open full tab" opens the current demo directly.
- All asset paths are relative, so the folder works at a domain root or a subpath.

No node_modules, screenshots or session logs are included.
