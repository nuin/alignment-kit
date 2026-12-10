# SDD ledger — plan: /Users/nuin/Projects/alignment-kit-r2b/docs/superpowers/plans/2026-12-08-genome-browser-r2b.md

Spec: docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md (approved 2026-12-08).
Feat worktree: /Users/nuin/Projects/alignment-kit-r2b, branch feat/genome-browser-r2b, base c3e9944.
Baseline (Node 22.14.0): npm test 151 files, 2445 tests pass.
Globals for every agent: .superpowers/sdd/2026-12-08-genome-browser-r2b/globals.md (plan header through Order and models).

## Rulings
- Ruling: branch feat/genome-browser-r2b from docs/genome-browser-r2b-design (c3e9944) — PR #55 is unmerged and the plan text must be in the branch — one rebase on master after #55 merges.
- Ruling: Fable 5.2 implements and reviews every task — the user said "let's Fable the shit out of this" (2026-12-08), which replaces the plan's Sonnet and default picks — extra tokens only.
- Ruling: fix rounds 1 to 5 dispatch fresh Fable implementers with the brief, report file and findings — workflow agents cannot be resumed — the report file carries the memory.
- Ruling: plan-mandated findings leave the fix loop and come back for a controller ruling after the wave — no fix contradicts the plan without a ruling — a later task in the same wave may build on the finding before the ruling.
- Ruling: Wave 3 runs as 2 workflow runs (Tasks 9 to 13, then 14 to 19) — the user caps a workflow run at 40 agents — none.
- Ruling: a task past a user size cap stops and reports, as the plan says — the caps are the user's — a pause for the user's answer.

## Preflight
- Scan table: preflight.md (Fable, 124 pair rows, 22 self rows, 12 defect rows, 11 constraint rows, 25 order rows; 17 conflicts).
- Ruling: C1 to C16 accepted as plan rulings P1 to P14 (plan section "Preflight rulings", commit 7686475) — the scan's evidence held against the spec — rework of the affected tasks only.
- Ruling: C9 synthetic 862-row ideogram gate kept and the spec amended — the review page listed it and the user answered "go" — one rerun with the UCSC file.
- Ruling: C10 the selection holds the Pane object and the spec amended — object identity keeps Review Focus 4 true — none at 1 pane.
- Ruling: C17 a text with no resolved token keeps the 0.7.0 message — the spec Anti-goals keep 0.7.0 tests unchanged — one message rule.
- Ruling: Task 7 chains after Task 6 in worktree t6 (P7) — Task 7 imports MAXTEXT from Task 6 — Task 7 starts later.

## Execution
- Workflow script: /Users/nuin/.claude/projects/-Users-nuin-Projects-alignment-kit/e3f15b3e-419c-4c2d-9589-981ae3570a28/workflows/scripts/r2b-wave-wf_74e078c1-8ce.js (args: wave, serial tasks, parallel lanes, merge).
- Wave 1 (Task 1): run wf_74e078c1-8ce started, BASE 7686475.
- Task 1: complete (commits 7686475..4f81d01, review clean, spec compliant, 0 fix rounds). DONE_WITH_CONCERNS. Sizes: element.js 83,710 (ceiling 83,730); rows raised index.js 82,944, react.js and svelte.js 83,968. npm test 152 files, 2,450 tests; Playwright 204 claimed.
- Ruling: TrackView keeps last and loading accessors beside P2's 5 — scripts/genome-browser-benchmark.mjs:81 reads t.loading and t.last, and the benchmark stays unedited — Task 18 must keep data, last and loading.
- Carry to Task 9: width(p) and x(e,p) ignore the pane (about 95 bytes of column math moved to Task 9, no added share); update and load index cells by panes.indexOf(p), undefined for a closed pane; Cell.progress has no reader; the m key and point() read the active pane with cells[0].
- Task 1: minor (deferred): docs/performance.md does not list the 3 row raises of Task 1.
- Task 1: cannot-verify open: Playwright 204 and sizes claimed without pasted output; npm run test:coverage failed 3 times at default workers under load 130 to 187 and passed with --maxWorkers=6. Next: rerun coverage at default workers on a quiet machine before Wave 2.
- Stopped 2026-12-08 21:30 CST: usage limit. Next: the cannot-verify check, then Wave 2 (serial 2, 3, 4; lanes t6 with Tasks 6 then 7 after Task 2, t8 with Task 8, t5 with Task 5 after Task 2; merge 6+7, 8, 5 after Task 4) with the same script.
- 2026-12-09 01:00: Task 1 cannot-verify check. Coverage at default workers passes (152 files, 2,450 tests; 95.62/90.45/95.18/99.04). check-size passes; element.js 81.7 KiB against 82.0. Playwright in the feat worktree hit the 600 s globalTimeout under load (178 passed, 23 did not run, 0 failed). Rerun per browser in detached worktree /Users/nuin/Projects/alignment-kit-r2b-pw at 4f81d01 (AK_PORT 4199), results in scratchpad r2b/pw-chromium.txt and pw-webkit.txt.
- Wave 2: run wf_077b22fa-463 started from 4f81d01 (serial 2, 3, 4; lanes t6 = 6 then 7, t8 = 8, t5 = 5; merge 6+7, 8, 5).
- Task 1 Playwright gate passes at 4f81d01: chromium 102 of 102; webkit 101 of 102, the 1 failure a page.goto timeout in tests/mask-exports-links.spec.ts:5, which passed 3 of 3 on rerun (brief's WebKit goto rule). Cannot-verify items closed.
- Wave 2: run wf_077b22fa-463 done, 19 agents. All 7 tasks reviewed clean after fixes; merge b44ebaf (lanes rebased clean, ff-only, 0 conflicts). npm test 153 files, 2,517 tests; check clean.
- Task 2: complete (commits 4f81d01..e96a366, 1 fix round). Task 3: complete (e96a366..46b90c2, 1 fix round). Task 4: complete (46b90c2..c3a2146). Task 6: complete (4f81d01..6f57db2, merged as 1da2ce3). Task 7: complete (5d82c03..81b59ce, merged as 7d3bda4). Task 8: complete (4f81d01..d056a7c, merged as 0286437). Task 5: complete (e96a366..760fcb7, merged as bec4eed). cli.js row raised to 27,648 (b44ebaf).
- Sizes at b44ebaf: index.js 84,475 (ceiling 84,373), element.js 85,985 (ceiling 85,880, row 86,016), worker 39,221 (ceiling 39,326), jbrowse.js 5,637. Task 6 spent 0 of its 250 share so far (no importer until Tasks 12 and 13), so the real overrun is about 355 bytes and the end margin about 823 bytes under 94,208.
- Ruling: T2 F2 createBrowser must not await the cytoband read — spec says the file never blocks start-up — fix in Task 23.
- Ruling: T3 F1 and F2 sub-pixel bands merge only with sub-pixel neighbors, darkest stain, at most W rects — the brief's run rule painted a 982 px gneg band dark and allowed 1 rect per row — fix in Task 23, test pins change.
- Ruling: T5 F1 pass loc()'s skip kind through for cytobands — same reason as sequence and aliases — fix in Task 23.
- Ruling: T7 F1 and F2 drop a bad groupContig, clear it with group, omit it from getState at 1 pane — 1-region state bytes stay 0.7.0 — fix in Task 23.
- Ruling: T2 minor `cytobands: ''` treated as absent — a fetch of the page URL breaks the caller-URL constraint — fix in Task 23.
- Ruling: T8 F1 read rows have no cache in 0.7.0 (layoutReads packs per fetch), so the per-contig cache serves feature rows only; Review Focus 2 holds for feature tracks — the plan premise named the wrong row kind — none.
- Ruling: T8 F2 kept: at 1 region a feature track that returns to a contig reuses that contig's rows from its last visit, where 0.7.0 repacked — stable rows on return, and every 0.7.0 test passes — one worker field if the user wants 0.7.0 repacking back; Task 20 names it in CHANGELOG.
- Task 2..8: minors (deferred), 44 lines: in the wave 2 workflow result (/private/tmp/claude-501/-Users-nuin-Projects-alignment-kit/61d749cd-0912-4092-bad8-3fcc48126095/tasks/wnfiu06c3.output); highlights: too-large cytoband fix text names chromSizes (spec-mandated), cytoband fix text duplicated in msg.ts, display-name rule duplicated in browser.ts and assembly.ts, 0 matching rows gives no message, docs/performance.md lacks Task 1 and cli.js row raises, msgs.ts comment says 2a.
- Wave 3a: Task 23 (rulings fix), then 9, 10, 11, 12 serial; lane t13 = Task 13 after Task 12; merge t13.
- Wave 3a: run wf_c07ff829-6ec started from b44ebaf (serial 23, 9, 10, 11, 12; lane t13 = 13 after 12; merge t13).
- Wave 3a: run wf_c07ff829-6ec done, 9 agents, about 12 h wall time (usage limit pauses).
- Task 23: complete (commits b44ebaf..92c5638, 1 fix round). element.js row raised to 87,040.
- Task 9: complete (commits 92c5638..a213d6a, 1 fix round). index.js 86,683 (510 over ceiling), element.js 88,191 (511 over); planned end margin now 667 bytes under 94,208. vue.js 65 bytes under its 88,064 row.
- Task 10: BLOCKED. The implementer's turn ended before its gates; 3 uncommitted files in the feat worktree (browser.ts, style.css, tests/browser-regions.test.ts). Full npm test showed 14 timeouts under machine load, none tied to the change.
- Task 13: not started (Task 12 not reached).
- Ruling: T9 F2 columns sit on whole pixels (floor the width, the last column takes the rest) — fractional translates blur 1 px lines at ratio 1 — Task 24 after Task 10; pane test pins change.
- Ruling: Task 10 resumes with a fresh Fable implementer that reviews and finishes the uncommitted work — the work matches the brief per its stop report — the next reviewer sees the whole diff.
- Task 9: minors (deferred): setLoci([]) throws an empty name; center line --ak-at is Infinity at ruler width 0 with 2+ regions; a region-count change refetches every alignment column; idle cancels by pane, so a 1-region zoom past the window lets one detail request finish; resize emits one loci event per changed pane; boxed message title shrinks to 0 px at 8 regions in 1,180 px; setTruncated box has no clip; tests/browser-size.test.ts:206 spy edited for the new draw signature (brief-forced).
- Wave 3a continued: serial 10 (resume), 24, 11, 12; lane t13 = 13 after 12; merge t13.
- Wave 3a continued: run wf_d2a539bd-533 started from a213d6a plus Task 10's uncommitted work (serial 10, 24, 11, 12; lane t13; merge t13).
- 2026-12-09 16:26: user said "don't run fable anymore for a while". Run wf_d2a539bd-533 stopped during Task 10 resume; HEAD a213d6a, Task 10 work still uncommitted in the feat worktree. Next: rerun the same args with a non-Fable model once the user picks one.
- 2026-12-09 21:00: PR #55 merged (8c37422, merge commit). Transfer to another computer: RESUME.md, r2b-wave.js (model from args.model) and wave3a-args.json written here; feat branch and wip/r2b-transfer pushed.
