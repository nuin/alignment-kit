# Release preparation

Four packages are released from this repository: `@nuin/msa-canvas` (npm and JSR), `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `@nuin/genome-browser` (npm only). They share one version and release from one `v<version>` tag. `release.yml` publishes `@nuin/genome-browser` only once its first-publish pull request adds it to the publish loop (see One-time setup). The GitHub repository `nuin/alignment-kit` is public. Each release has a `v<version>` git tag and a GitHub release.

## Release decisions

- Names: `@nuin/msa-canvas`, `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `@nuin/genome-browser`, under the npm user scope `nuin`. `@nuin/msa-canvas` is also on the JSR scope `@nuin`.
- Lockstep: all four packages carry the same version. `0.7.0` is the first split release of `@nuin/msa-canvas`, `@nuin/genome-canvas` and `@nuin/synteny-canvas`. `@nuin/genome-browser` carries the same version number in `packages/genome-browser/package.json` and is first published by hand, as One-time setup describes. The new packages live in `packages/genome-canvas`, `packages/synteny-canvas` and `packages/genome-browser`, are built from `src/` by `scripts/build-packages.mjs` and bundle the shared modules, so none has a runtime dependency. `@nuin/msa-canvas` does not depend on them. Its `./genome*` and `./synteny*` entries stay in 0.7.0 as deprecated and are removed in 0.8.0.
- License: MIT, copyright Bioinformat. Third-party MIT and OFL notices remain in `THIRD_PARTY_NOTICES.md`.
- Versions: `0.1.0` (commit `0e1b6ef`, tag `v0.1.0`), then `0.2.0`, `0.3.0`, `0.4.0` and `0.5.0`, public, on the `latest` tag. The `v0.5.1` source tag was preserved after its release job was cancelled before registry publication; `0.5.2` includes those changes and the mirror fix below.
- JSR publishes the core TypeScript source (`deno.json`). React, Svelte, PAVI and CSS stay npm-only. The genome entries and their wrappers stay npm-only: `deno.json` exports only `./src/index.ts`.

## Automated release

`.github/workflows/release.yml` runs when a `v*` tag is pushed. It has two jobs. `verify` holds a read-only token. It checks that the tag matches the version in `package.json`, `package-lock.json`, `deno.json` and each `packages/*/package.json`, then runs `release:check`, Knip/Aislop and the Chromium/WebKit suite. `publish` starts only after `verify` passes and is the only job with `contents: write` and `id-token: write`. It installs npm 11.5.1 exactly, builds, then runs `npm publish --access public --provenance` (trusted publishing) in `packages/genome-canvas`, `packages/synteny-canvas` and the repository root, in that order, then `deno publish` and `gh release create --generate-notes`. It does not publish `packages/genome-browser` until the first-publish pull request adds it to that loop. A package whose version is already on the registry is skipped, so a run that failed half way can be started again. The new packages go first, so a package without trusted publishing set up stops the run before `@nuin/msa-canvas` is published. Raise the npm pin by editing the workflow.

Pull-request CI runs the same package, quality and browser checks plus `npm pack --dry-run` in the root and in each `packages/*` folder, and `deno publish --dry-run`. The pack step prints the archive file list and size; it does not contact the registry, so a pull request that keeps an already published version still passes. CI retains browser reports, failure screenshots and traces for 14 days.

CI also runs `npm run test:coverage` and keeps `coverage/lcov.info` for 14 days. `vitest.config.ts` fails the run below 90% statements, 85% branches, 90% functions and 95% lines of `src/`. These floors are the measured values (90.64, 85.00, 93.07 and 97.91) rounded down to a multiple of 5. The branch floor has no slack: 4705 of 5535 branches are covered, and 4704 reads as 84.99%. `tests/version-sync.test.ts` fails when the version files of the root, the lock file, `deno.json` and each `packages/*/package.json` disagree, so a partial bump fails in pull-request CI.

Both workflows use Ubuntu 24.04, which is supported by Playwright 1.58.2. `package.json` pins `@playwright/test` to that exact version. Update the runner image and browser tooling together; the Ubuntu 26.04 image behind `ubuntu-latest` cannot install this version's browser dependencies.

Before installing browser dependencies, both workflows select Ubuntu's official HTTPS archive and security mirror in the runner's APT mirror list. The runner's regional AWS mirror repeatedly downloaded packages at only tens of kilobytes per second during the 0.5.1 release. This override follows the [runner image's APT mirror configuration](https://github.com/actions/runner-images/blob/main/images/ubuntu/scripts/build/configure-apt-sources.sh) and retains signed-package verification.

One-time setup:

- On npmjs.com, open `@nuin/msa-canvas` > Settings > Trusted publishing and add GitHub Actions: owner `nuin`, repository `alignment-kit`, workflow `release.yml`. npm then accepts the workflow's OIDC token, so no npm token is stored.
- First publish of `@nuin/genome-canvas` and `@nuin/synteny-canvas`: npm trusted publishing can only be set up for a package that already exists. Before the first tag, run `npm publish --access public` once in each of `packages/genome-canvas` and `packages/synteny-canvas` (after `npm run build`, as a user with publish rights on the `@nuin` scope, or with a short-lived token that you revoke afterwards). Publish `0.7.0` this way, or publish it first and let the tag run skip it. Then open each package on npmjs.com > Settings > Trusted publishing and add GitHub Actions with the same owner `nuin`, repository `alignment-kit` and workflow `release.yml`. Later releases need no manual step.
- First publish of `@nuin/genome-browser` is manual, for the same reason. The `release.yml` publish loop does not list it yet. After `npm run build`, run `npm publish --access public` once in `packages/genome-browser` as a user with publish rights on the `@nuin` scope (or with a short-lived token that you revoke afterwards), with the version that the tag will carry. Then open the package on npmjs.com > Settings > Trusted publishing and add GitHub Actions with owner `nuin`, repository `alignment-kit` and workflow `release.yml`. Then, in a pull request, add `packages/genome-browser` to the publish loop of `release.yml`, before the root. `tests/version-sync.test.ts` and the tag check already cover its `package.json`. That pull request also updates the 3 pins in `tests/docs-genome-browser.test.ts` that say the browser is not on npm yet and that read the `## Unreleased` notes.
- Create the `@nuin/msa-canvas` package on jsr.io and link it to `nuin/alignment-kit` in its settings. JSR then accepts the workflow's GitHub OIDC token, so no JSR secret is stored.

To release: bump `version` in `package.json`, `package-lock.json`, `deno.json`, `packages/genome-canvas/package.json`, `packages/synteny-canvas/package.json` and `packages/genome-browser/package.json` together (and the `@nuin/msa-canvas` peer range of `packages/synteny-canvas` when the minimum changes), set the same version in the four binding files `python/pyproject.toml`, `python/msa_canvas/__init__.py` (`__version__`), `r/msacanvas/DESCRIPTION` (`Version:`) and `r/msacanvas/inst/htmlwidgets/msacanvas.yaml` (`version:` of the `msa-canvas` dependency), add notes to `CHANGELOG.md`, merge to master after CI passes, then create and push the matching annotated tag on that merge commit (for example, `git tag -a v0.5.2 -m v0.5.2` followed by `git push origin v0.5.2`).
- Review the current [browser performance and accessibility evidence](performance.md) before tagging. Timing results are hardware-specific; native screen-reader testing has a separate status.

Authentication is checked with `npm whoami`. No credentials are stored in the repository.

## 0.6.0 size budgets

Variant cards and the expanded Position inspector increase the shared viewer and stylesheet. React, Svelte and Vue each have a budget of 112,640 bytes (110 KiB, previously 109 KiB), including static chunks. The Node 22 CI run measured React at 111,976 bytes and Svelte at 111,756 bytes; gzip sizes vary with the Node/zlib version. The local Vue measurement was 111,821 bytes. The stylesheet measured 7,217 bytes and has a budget of 7,680 bytes (7.5 KiB, previously 7 KiB). Other entry budgets are unchanged. `npm run check:size` continues to enforce every entry limit.

## Reproduce the release candidate

Use Node 22.20 or later and the committed lockfile:

```sh
npm ci
npm run release:check
npm run check:quality
npx playwright install chromium webkit
npm run test:browser
deno publish --dry-run --allow-dirty
npm pack --dry-run
for dir in packages/*; do (cd "$dir" && npm pack --dry-run); done
npm pack
```

`release:check` runs unit/lifecycle/SSR/worker tests, TypeScript and Svelte checks, the distributable build, real-dataset verification, demo/guide build, and packed React/Svelte consumer builds. Browser interaction tests run separately:

```sh
npx playwright install chromium webkit
npm run test:browser
```

Review menus in both themes, keyboard navigation, narrow layouts, protein/DNA/RNA switching, all palette legends, data replacement, mount/unmount, real large-alignment scrolling and figure exports. Load the genome demo, load a bgzipped VCF with its `.tbi`, and confirm the genome worker loads from the packed package. Open `/examples/browser/`, load a BAM with its `.bai` and confirm `browser-worker.js` loads from the packed `@nuin/genome-browser`. Confirm workers load from the packed package in supported browsers. See [performance and validation](performance.md).

## Package contents

The package allowlist includes the distributable modules, declarations, module worker, CSS, fonts and their license; the README; developer reference pages (`docs/reference`); user guide, screenshots and JSON configuration/schema; validation notes; and third-party notices. Synthetic/real demo alignments, benchmark scripts, audit source inventories, tests and development dependencies are not distributed as runtime assets.

Core has no runtime package dependencies. React and Svelte are optional peers. A consumer imports only the integration it uses. Source maps include implementation source; publishing the package is not a way to keep that implementation secret.

The packed-consumer check extracts the actual npm archive into a separate directory and builds React and Svelte consumers against locally installed framework peers. It also builds Vue and `<msa-genome>` consumers. It checks SSR imports, including the genome entries, and that Vite emits `genome-worker-*.js`. It loads `msa-genome.global.js` from a plain HTML file in JSDOM and checks that `<msa-genome>` is defined. It validates required archive contents. The browser suite opens these built consumers and checks worker execution, styles and coordinate navigation in Chromium and WebKit. These checks do not prove registry authentication, permission to publish or fresh-install behavior under every package manager.

## 0.7.0 package budgets

`@nuin/genome-canvas` and `@nuin/synteny-canvas` each have a budget file, `packages/<name>/size-budget.json`, that `npm run check:size` reads after the root budgets. Each limit is the gzip size measured on 2026-12-02 plus 10%, rounded up to a whole KiB. Measured gzip bytes, with static chunks, then the limit:

| Package | Entry | Measured | Limit |
|---|---|---|---|
| genome-canvas | `index.js` | 26,644 | 29,696 |
| genome-canvas | `react.js` | 27,632 | 30,720 |
| genome-canvas | `svelte.js` | 27,431 | 30,720 |
| genome-canvas | `vue.js` | 27,847 | 30,720 |
| genome-canvas | `element.js` | 28,043 | 31,744 |
| genome-canvas | `genome-worker.js` | 10,788 | 12,288 |
| genome-canvas | `genome-canvas.global.js` | 27,657 | 30,720 |
| genome-canvas | `style.css` | 2,830 | 4,096 |
| synteny-canvas | `index.js` | 40,144 | 45,056 |
| synteny-canvas | `react.js` | 41,153 | 46,080 |
| synteny-canvas | `svelte.js` | 40,960 | 45,056 |
| synteny-canvas | `vue.js` | 41,369 | 46,080 |
| synteny-canvas | `element.js` | 41,566 | 46,080 |
| synteny-canvas | `msa.js` | 4,992 | 6,144 |
| synteny-canvas | `synteny-worker.js` | 12,636 | 14,336 |
| synteny-canvas | `synteny-canvas.global.js` | 39,273 | 44,032 |
| synteny-canvas | `synteny-prep.js` | 8,904 | 10,240 |
| synteny-canvas | `style.css` | 2,702 | 3,072 |

`release:check` also runs `scripts/check-packages.mjs`. It packs each new package and installs the tarball alone, with no `@nuin/msa-canvas`, into a temporary consumer. The consumer type-checks under node16 and bundler resolution, builds React, Svelte, Vue and custom element pages with Vite (and fails unless Vite emits the package's worker from its own `dist/`), imports every entry on the server and through `require()`, loads the global bundle in JSDOM, and for `@nuin/synteny-canvas` compares the `.syn` bytes of `synteny-canvas prep` with those of `msa-canvas synteny prep`. It fails if the archive holds source maps, tests, fixtures or any file outside `dist`, `bin`, `package.json`, `README.md` and `LICENSE`.

## Genome size budgets

`npm run check:size` enforces gzip budgets for the genome artifacts: `dist/genome.js` (54,272 bytes), `genome-react.js`, `genome-svelte.js`, `genome-vue.js` and `genome-element.js` (55,296 each, including static chunks), `genome-worker.js` (12,288) and `msa-genome.global.js` (28,672, worker inlined, no `import.meta`). A local build on 2026-12-01 measured 50,967, 52,138, 51,937, 52,357, 52,555, 10,841 and 27,657 bytes in that order. Record the CI values for each release.

## Publishing a version

Bump the version in `package.json`, `package-lock.json`, `deno.json` and each `packages/*/package.json` together. Set the same version in `python/pyproject.toml`, `python/msa_canvas/__init__.py` (`__version__`), `r/msacanvas/DESCRIPTION` (`Version:`) and `r/msacanvas/inst/htmlwidgets/msacanvas.yaml` (`version:` of the `msa-canvas` dependency). `scripts/sync-bindings.mjs` exits with status 1 and names each file that differs from `package.json`; `npm test` runs it, so `release:check` fails on a partial bump. The Python and R packages are not published by `release.yml`. Keep the file allowlist and third-party notices intact. Rebuild and rerun the checks against that exact version.

Check the intended account and inspect the archive before the irreversible registry step:

```sh
npm whoami --registry=https://registry.npmjs.org
npm pack --dry-run
```

Publish to the `latest` tag (use `--tag next` for a prerelease):

```sh
npm publish --access public --registry=https://registry.npmjs.org
```

Use the authentication/2FA workflow required by npm. Do not place one-time codes or tokens in files or commit messages. Do not use the public-access command for an intended private package. After publication, verify the registry's name, version, access and tarball, install that exact registry version in clean JavaScript/React/Svelte consumers, and verify worker/CSS resolution. Record the published version and its source commit.

Official references: [publishing scoped public packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/), [package.json fields](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/), and [package README guidance](https://docs.npmjs.com/about-package-readme-files/).
