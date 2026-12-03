# Separate packages for the genome and synteny views

## Intent

The repository currently ships one npm package, `@nuin/msa-canvas`, with the genome view and the synteny atlas as subpath entries (`./genome`, `./synteny`). The user wants to install each tool on its own, then cut a release. Someone who wants only the synteny atlas should not install the alignment viewer, and the reverse.

## Decisions (user)

- New package names: `@nuin/genome-canvas` and `@nuin/synteny-canvas`.
- `@nuin/msa-canvas` keeps `./genome` and `./synteny` for one release, marked deprecated, and removes them in the release after.

## Approaches

1. **Recommended: three publishable packages in one repository, source stays in `src/`.** Two new folders, `packages/genome-canvas/` and `packages/synteny-canvas/`, each hold a `package.json`, a README and a build step. Each build bundles from `src/genome*` or `src/synteny*`. Shared helpers (`canvas.ts`, `lifecycle.ts`, `selects.ts`, `genome/source.ts`, the CSS tokens) are bundled into each package, so each package keeps zero runtime dependencies. Tests, the demo and the docs stay where they are.
2. **Move everything into an npm workspaces monorepo** (`packages/msa-canvas`, `packages/genome-canvas`, `packages/synteny-canvas`, plus a private `packages/shared`). This is cleaner long term. It moves every path in the build, test, CI, Python and R binding and docs setup in one change.
3. **Keep one package and document per-entry imports.** Bundlers already drop unused entries. This does not give a separate install, so it does not meet the request.

## Design (approach 1)

- `@nuin/genome-canvas` exports `.` (`GenomeViewer`, `createGenomeViewer`), `./react`, `./svelte`, `./svelte/GenomeViewer.svelte`, `./vue`, `./element` (`<msa-genome>`), `./genome-worker.js`, `./genome-canvas.global.js` (global `MsaGenome`) and `./style.css`.
- `@nuin/synteny-canvas` exports `.`, `./react`, `./svelte`, `./vue`, `./element` (`<msa-synteny>`), `./msa`, `./synteny-worker.js`, `./synteny-canvas.global.js` (global `MsaSynteny`) and `./style.css`. It also ships a `synteny-canvas` bin with `synteny-canvas prep`.
- `./msa` (open a block as an `Alignment`) bundles the model code it needs. `@nuin/msa-canvas` is an optional peer dependency for viewing the result.
- `style.css` per package holds the shared tokens plus that view's rules. It is built from the same source files as `@nuin/msa-canvas/style.css`.
- `@nuin/msa-canvas` 0.7.0 keeps its own `./genome*` and `./synteny*` builds from the same source, with `@deprecated` JSDoc and a README note naming the new package. It does not depend on the new packages, so it keeps zero runtime dependencies. `msa-canvas synteny prep` keeps working and prints a one-line deprecation notice.
- Versions run in lockstep: all three packages release as `0.7.0` from one `v0.7.0` tag. The release workflow verifies all three versions, packs all three, and publishes all three with provenance.
- JSR keeps publishing only `@nuin/msa-canvas` core source. The new packages are npm-only, as the genome and synteny entries are today.
- `scripts/check-package.mjs` and `tests/package-entries.test.ts` cover each package: pack it, install it in a temp consumer, build React, Svelte and Vue consumers, run the SSR checks, and check the size budgets.
- The Python and R bindings wrap only the alignment viewer, so they do not change apart from the version bump.

## Left to the builder

- Size budgets for the new packages: start from the current entry budgets.
- Whether the per-package READMEs are generated from `docs/reference/genome.md` and `synteny.md` or written by hand.

## Needs the user

- npm trusted publishing can only be set up for a package that already exists. The first `0.7.0` publish of `@nuin/genome-canvas` and `@nuin/synteny-canvas` needs one manual `npm publish` by the user, or a short-lived token. After that, add GitHub Actions trusted publishing in each package's npm settings (owner `nuin`, repository `alignment-kit`, workflow `release.yml`).
- Pushing the `v0.7.0` tag publishes to npm. The user does that step.
