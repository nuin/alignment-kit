# Resume the genome browser 2b build on another computer

State on 2026-12-09, 21:00 CST.

- `master` holds the 2b spec and plan (PR #55 merged as 8c37422, a merge commit, so the feat branch needs no rebase).
- `feat/genome-browser-r2b` at a213d6a (pushed): Tasks 1 to 9 and 23 done and reviewed, Wave 2 lanes merged.
- `wip/r2b-transfer` (pushed): one commit on a213d6a that holds Task 10's uncommitted work (`src/browser/browser.ts`, `src/browser/style.css`, `tests/browser-regions.test.ts`), this workspace folder (force-added; it is git-ignored) and the workflow script `r2b-wave.js`. Never merge it.

## Restore (paths assume the same `/Users/nuin` home)

```sh
cd /Users/nuin/Projects/alignment-kit && git fetch origin
git worktree add /Users/nuin/Projects/alignment-kit-r2b feat/genome-browser-r2b
cd /Users/nuin/Projects/alignment-kit-r2b
git checkout origin/wip/r2b-transfer -- .
git reset -q
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm ci --no-audit --no-fund
git status --short   # expect 3 modified files: browser.ts, style.css, tests/browser-regions.test.ts
```

Checks before trusting this note: `git log --oneline -1` gives a213d6a; `ls .superpowers/sdd/2026-12-08-genome-browser-r2b` lists `progress.md`, `globals.md`, 24 briefs, `r2b-wave.js`, `wave3a-args.json`. Node 22.14.0 must exist at the nvm path above, or the PATH prefix in `r2b-wave.js` (constant `NODE`) and in `globals.md` changes. The superpowers plugin 7.0.2 path in `r2b-wave.js` (constant `S`) must exist; the scripts `review-package` and `task-brief` live there.

## Prompt for the new session

Paste this into Claude Code started in `/Users/nuin/Projects/alignment-kit-r2b`:

> Resume the @nuin/genome-browser release 2b build. Read `/Users/nuin/Projects/alignment-kit-r2b/.superpowers/sdd/2026-12-08-genome-browser-r2b/RESUME.md`, then the ledger `progress.md` in the same folder. Use superpowers:subagent-driven-development; the ledger says where to resume. Do not use Fable models until I say so. Next: run Wave 3a (Task 10 resume, Tasks 24, 11, 12, then Task 13 in its own worktree) with the Workflow tool, `scriptPath` = the workspace's `r2b-wave.js`, `args` = the contents of `wave3a-args.json`. Set `args.model` to the model I pick before launching.

## After Wave 3a

- Wave 3b: Tasks 14, 15, 16, 17, 18 serial in the feat worktree, then Task 19 (wrappers) in its own worktree after Task 18. P14: Task 14 starts after Task 13 merges.
- Wave 4: Tasks 20, 21, 22. Ask the user first whether to clone the pinned corpora into `../audit-corpora` for Task 22 Step 4.
- Final whole-branch review (most capable allowed model) over `git merge-base master HEAD`..HEAD, one fix wave, then a PR from `feat/genome-browser-r2b` to master.
- Ledger rules: one completion line per task, every ruling as `Ruling: what, why, cost if wrong`, deferred minors listed for the final review.
