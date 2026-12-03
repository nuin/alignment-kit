# Separate genome and synteny packages: implementation plan

**Goal:** publish `@nuin/genome-canvas` and `@nuin/synteny-canvas` next to `@nuin/msa-canvas`, all at 0.7.0 from one tag, with updated docs and an updated bioinformat.org site.

**Spec:** `docs/superpowers/specs/2026-12-02-split-packages-design.md`

## Global Constraints

- Each package has zero runtime dependencies. Shared helpers are bundled into each package.
- Node >= 22. Version 0.7.0 in all three packages, `package-lock.json`, `deno.json`, the Python and R binding version files (see `docs/RELEASE.md`), and `tests/version-sync.test.ts`.
- `@nuin/msa-canvas` keeps `./genome*` and `./synteny*` for 0.7.0, with `@deprecated` JSDoc on their public exports and a README note. They are removed in 0.8.0.
- `msa-canvas synteny prep` keeps working and prints one deprecation line to stderr naming `npx synteny-canvas prep`.
- Coverage floors stay at statements 90, branches 85, functions 90, lines 95.
- No change to the Python or R binding code apart from the version.

## Task 1: Package folders and builds

- Create `packages/genome-canvas/` and `packages/synteny-canvas/`, each with `package.json` (MIT license, repository `nuin/alignment-kit`, a `directory` field, `files`, `exports`, `sideEffects`, `types`, optional peer dependencies `react`, `svelte` and `vue` as in the root), `README.md` and `LICENSE` (a copy).
- Exports follow the spec's Design section exactly. The global bundles are named `genome-canvas.global.js` and `synteny-canvas.global.js`. The global names `MsaGenome` and `MsaSynteny` and the element names do not change.
- `scripts/build-packages.mjs` builds both into `packages/*/dist/` with esbuild (same options as `scripts/build.mjs`), plus `.d.ts` files through `tsc` and `style.css` (shared tokens plus that view's rules). Add `npm run build:packages`, and run it from `npm run build`.
- `@nuin/synteny-canvas` has `bin: { "synteny-canvas": "bin/synteny-canvas.mjs" }`, which runs `prep`.
- `./msa` lists `@nuin/msa-canvas` as an optional peer dependency.
- Add `packages/*/dist` to `.gitignore`.
- Tests: extend `tests/package-entries.test.ts` so it asserts every export path of both packages exists after the build. Add size budgets per package entry to `scripts/size-budget.json`, or a per-package budget file read by `check:size`.

## Task 2: Packed-consumer checks

- Extend `scripts/check-package.mjs`, or add `scripts/check-packages.mjs` and call it from `check:package`. It packs each new package and installs the tarball into a temp consumer. It builds React, Svelte and Vue consumers for each, runs the SSR import checks, and loads the global bundle.

## Task 3: Deprecation in msa-canvas

- Add `@deprecated Use @nuin/genome-canvas` and `@deprecated Use @nuin/synteny-canvas` JSDoc to the public exports of `src/genome.ts`, `src/synteny.ts`, `src/synteny-msa.ts` and their wrappers.
- Add the stderr notice to `msa-canvas synteny prep` in `bin/msa-canvas.mjs`, with a test.

## Task 4: Release workflow and version

- `.github/workflows/release.yml` verifies that the tag matches all three package versions. It runs the checks and then runs `npm publish --access public --provenance` in the root and in each `packages/*`.
- PR CI runs `npm pack --dry-run` for each package.
- Bump to 0.7.0 everywhere listed in Global Constraints. `tests/version-sync.test.ts` also checks both package.json files.

## Task 5: Documentation

- `README.md`: an install section with three packages, a short "which package" table, and the deprecation note. Update the developer reference table.
- `docs/reference/genome.md` and `docs/reference/synteny.md`: imports and install lines use the new package names. Each states that the old `@nuin/msa-canvas/genome` or `/synteny` path still works in 0.7.0 and is removed in 0.8.0. Update the CLI command to `synteny-canvas prep`.
- `docs/RELEASE.md`: three packages, the lockstep version, a first-publish note for the new packages (one manual `npm publish` per package, then trusted publishing in npm settings), and the tag step.
- `CHANGELOG.md`: add a 0.7.0 entry. `USER_GUIDE` and `CLAUDE.md`: package layout and commands.
- Per-package READMEs: install, a minimal example, framework wrappers, a link to the reference page.
- The examples in `examples/genome/` and `examples/synteny/` import from the new package names through Vite aliases to the source.

## Task 6: bioinformat.org site (repository `~/Projects/bioinformat-new`, own worktree and branch)

- Update the `/msa-canvas` page and `src/lib/data/projects.ts` to present three tools with their install lines.
- Add `/genome-canvas` and `/synteny-canvas` product pages in the style of `/msa-canvas`. Each gets a live demo using the published packages at `^0.7.0`, with synthetic data copied from the alignment-kit demos and labeled synthetic.
- Add nav entries for the two pages.
- The site PR builds only after 0.7.0 is on npm. Its description says so.
- Run `bun run check`, `bun run test` and `bun run check:site`. Mark any step that is blocked by the unpublished packages as blocked.

## Review Focus

- A consumer installing only `@nuin/synteny-canvas` gets a working worker URL. `new URL('./synteny-worker.js', import.meta.url)` must resolve inside that package's `dist/`.
- The `style.css` of each package themes its view with no `@nuin/msa-canvas` CSS present.
- `synteny-canvas prep` produces byte-identical `.syn` output to `msa-canvas synteny prep`.
- Type declarations of the new packages do not reference paths that exist only in the root package.
- The packed tarball of each package contains no test fixtures and no source maps that point outside the package.
