# Genome browser release 2b: build record

Release 2b of `@nuin/genome-browser` (cytoband ideogram, up to 8 regions side by side) merged on 2026-12-14 as `91456e5` (PR #56). Spec: `docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md`. Plan: `docs/superpowers/plans/2026-12-08-genome-browser-r2b.md`. The build ran 31 tasks: the plan's 22 and 9 added during the build (23 to 31). This file keeps the decisions taken during the build and the items left for release 2c. Names such as `task-25-brief.md`, `progress.md` and `wave3b-minors.md` refer to files of the build workspace, which was removed after the merge; the commits on `master` hold the work itself.

## Decisions the maintainer made

- 2026-12-08: the design and its size caps: 94,208 gzip bytes for `index.js` and the 4 wrappers, 41,984 for `browser-worker.js`.
- 2026-12-09: stop using Fable for the build; Sonnet implements and reviews from Task 10 on, Opus takes fix rounds 4 and 5.
- 2026-12-14: clone the 10 pinned corpora for the clean-room similarity screen.
- 2026-12-14: the 4-region reads gate moves from 1.5 to 3 times the 1-region first draw. The one worker decodes the 4 windows of 7 kb in turn, at 25 to 33 ms each, and the measured ratio is 2.4 to 2.8.
- 2026-12-14: keep 3 differences from 0.7.0 at 1 region, named in the spec Anti-goals: the overview hover gives the contig position with no hover line; the extent bar draws only over the selected item's contig (0.7.0 drew it over any contig); a feature track keeps its row layout on return to one of its last 8 contigs.

## Rulings made during the build (34)

The build controller decided these without asking, in this order. Each row gives the decision, the reason, and the cost if the decision is wrong.

| # | Decision | Reason | Cost if wrong |
|---:|---|---|---|
| 1 | branch feat/genome-browser-r2b from docs/genome-browser-r2b-design (c3e9944) | PR #55 is unmerged and the plan text must be in the branch | one rebase on master after #55 merges. |
| 2 | Fable 5.2 implements and reviews every task | the user said "let's Fable the shit out of this" (2026-12-08), which replaces the plan's Sonnet and default picks | extra tokens only. |
| 3 | fix rounds 1 to 5 dispatch fresh Fable implementers with the brief, report file and findings | workflow agents cannot be resumed | the report file carries the memory. |
| 4 | plan-mandated findings leave the fix loop and come back for a controller ruling after the wave | no fix contradicts the plan without a ruling | a later task in the same wave may build on the finding before the ruling. |
| 5 | Wave 3 runs as 2 workflow runs (Tasks 9 to 13, then 14 to 19) | the user caps a workflow run at 40 agents | none. |
| 6 | a task past a user size cap stops and reports, as the plan says | the caps are the user's | a pause for the user's answer. |
| 7 | C1 to C16 accepted as plan rulings P1 to P14 (plan section "Preflight rulings", commit 7686475) | the scan's evidence held against the spec | rework of the affected tasks only. |
| 8 | C9 synthetic 862-row ideogram gate kept and the spec amended | the review page listed it and the user answered "go" | one rerun with the UCSC file. |
| 9 | C10 the selection holds the Pane object and the spec amended | object identity keeps Review Focus 4 true | none at 1 pane. |
| 10 | C17 a text with no resolved token keeps the 0.7.0 message | the spec Anti-goals keep 0.7.0 tests unchanged | one message rule. |
| 11 | Task 7 chains after Task 6 in worktree t6 (P7) | Task 7 imports MAXTEXT from Task 6 | Task 7 starts later. |
| 12 | TrackView keeps last and loading accessors beside P2's 5 | scripts/genome-browser-benchmark.mjs:81 reads t.loading and t.last, and the benchmark stays unedited | Task 18 must keep data, last and loading. |
| 13 | T2 F2 createBrowser must not await the cytoband read | spec says the file never blocks start-up | fix in Task 23. |
| 14 | T3 F1 and F2 sub-pixel bands merge only with sub-pixel neighbors, darkest stain, at most W rects | the brief's run rule painted a 982 px gneg band dark and allowed 1 rect per row | fix in Task 23, test pins change. |
| 15 | T5 F1 pass loc()'s skip kind through for cytobands | same reason as sequence and aliases | fix in Task 23. |
| 16 | T7 F1 and F2 drop a bad groupContig, clear it with group, omit it from getState at 1 pane | 1-region state bytes stay 0.7.0 | fix in Task 23. |
| 17 | T2 minor `cytobands: ''` treated as absent | a fetch of the page URL breaks the caller-URL constraint | fix in Task 23. |
| 18 | T8 F1 read rows have no cache in 0.7.0 (layoutReads packs per fetch), so the per-contig cache serves feature rows only; Review Focus 2 holds for feature tracks | the plan premise named the wrong row kind | none. |
| 19 | T8 F2 kept: at 1 region a feature track that returns to a contig reuses that contig's rows from its last visit, where 0.7.0 repacked | stable rows on return, and every 0.7.0 test passes | one worker field if the user wants 0.7.0 repacking back; Task 20 names it in CHANGELOG. |
| 20 | T9 F2 columns sit on whole pixels (floor the width, the last column takes the rest) | fractional translates blur 1 px lines at ratio 1 | Task 24 after Task 10; pane test pins change. |
| 21 | Task 10 resumes with a fresh Fable implementer that reviews and finishes the uncommitted work | the work matches the brief per its stop report | the next reviewer sees the whole diff. |
| 22 | Sonnet implements, reviews and fixes every task from here; fix rounds 4 and 5 run on Opus | the user stopped Fable on 2026-12-09, global CLAUDE.md makes Sonnet the subagent default and keeps Opus for hard work | Tasks 11 and 14 (planned for Fable) may need more fix rounds. Supersedes the "fresh Fable implementer" ruling for Task 10. |
| 23 | every prompt carries the load rule (Vitest --maxWorkers=6, Playwright one project per run, 3 of 3 alone = load timeout) and Task 10's implementer writes its report before the long gates | load 162 on 16 cores from another project's workflow ended Task 10's last turn | slower gates only. |
| 24 | the Task 24 gap runs as controller Task 25 (brief task-25-brief.md), first in Wave 3b's serial chain | a fresh implementer, review and fix loop fit the workflow script; the fix is test-only | none. |
| 25 | the plan table ceilings for Tasks 15 to 19 stay as written | the branch ends under the Task 19 ceilings, so the per-task overruns (T14 +309/+452, T15 +292/+433, T16 +197/+338, T17 over at base) cancel out | the PR body lists the raised rows instead. |
| 26 | the gate amendment runs as Task 26 (brief task-26-brief.md) in a 1-task workflow, and Task 22 completes when Task 26 does | F1 is Task 22's only open finding; F2 and F3 were fixed in round 1 | none. |
| 27 | core-10+draw-2+api-4 settle without amending the spec's 4-addition list | the overview hover giving the contig position is part of the approved overview click and drag addition; the extent bar keyed on the item's contig fixes a 0.7.0 bug (a chr1 extent drawn over a chr2 view) and goes under Fixed in CHANGELOG; the row cache per contig is named per ruling T8 F2 | a user who wants strict 1-region pixel identity loses the hover line on the overview and gets no extent bar after a contig change. |
| 28 | api-1 (<msa-browser locus> attribute) is fixed in code | spec L118 promises it and element.js has room | if bytes run out, Task 28 stops and asks, since the fallback amends the spec. |
| 29 | the 16 parked items stay parked as the triage gives them (input-5, input-10, input-12, draw-3, tests-2, tests-3, tests-5, tests-6, tests-11, spec-9, L-T13-ASK, L-PARK-W2, L-PARK-T9, L-PARK-W3A, L-PARK-W3B, L-PARK-W4), each with the triage's ruling in final/review-result.json | spec-9 runs as a controller gate (test:coverage) before the PR | the parked items reach 2c or the user through the PR body. |
| 30 | the fix wave runs as Tasks 27 (browser.ts and locus.ts, 19 items), 28 (export, ruler, wrappers, detail, CLI, 7 items), 30 (tests and benchmark wait, 9 items), 29 (docs, 11 items), serial in that order through r2b-wave.js with per-task review | one fixer for 46 items across 20 files would run out of turns; docs go last so they describe the fixed code | more review agents than one focused re-review; a whole fix-range re-review on Opus follows. |
| 31 | the 1-region figure pin moves from sha1 6175e3be (Task 18, with cytobands) to 2ab996ed (no cytobands, identical at b23c1e4 per Task 30) | spec-5 changes the ideogram draw order by design and 0.7.0 cannot draw cytobands | the pin no longer covers the ideogram path at 1 region. |
| 32 | the input-8 regression gets a one-line Task 31 (brief task-31-brief.md, Sonnet implementer and reviewer) before the PR | it breaks the 1-region DOM Global Constraint and the re-reviewer gives a test-backed one-line guard | a second small fix pass beyond the one fix wave the SDD final review allows. |
| 33 | the re-review minors are parked for 2c and listed in the PR body, and the spec L40 wording that names the extent bar and the kept feature rows stays, flagged in the PR body for the user's approval | they are docs wording or narrow cosmetic paths with no wrong data | the user may want the spec list held to 4 additions. |
| 34 | no rebase on master | origin/master holds only the merge commit 8c37422 of PR #55, whose content is already in the branch (merge base 7686475, merge-tree clean) | none; supersedes the rebase in the first ruling. |

## Items parked for release 2c

### From the final whole-branch review (16)

- **input-5**: A pick in a multi-token field writes only the name, and go() takes the first equal name, so a repeated name (U6, tRNA genes) opens the wrong copy. Ruling: Park: carry the picked NameHit keyed by its token span into go - it needs state across toolbar and browser, more than a line - a repeated name opens its first index copy until 2c.
- **input-10**: 8 regions on contigs with names over about 275 characters pass the 2,400-character cleanState cap, so setState(getState()) throws and readHash drops the link. Ruling: Park: refuse in openLoci when locText passes MAXTEXT, or raise the cap - real assemblies have no contig names this long, and 0.7.0 has the same class of failure at 1 region past 500 - a lost link on synthetic long names.
- **input-12**: ideo() walks every band of the contig on every paint of every column. At the 1,000,000-row cap and 8 columns, one paint takes 71 to 89 ms. Ruling: Park: cache merged runs per contig and width - the gated 862-row file draws in 0.035 ms, and a million-band file is hostile input that does not crash - slow panning at 8 regions on such a file.
- **draw-3**: Feature density and junction arcs still scale to each column's own maximum. Ruling: Park: spec L146 names only signal, coverage and variant density, so this meets the spec - adding featureMax and arcMax costs bytes on every entry - unequal heights read as equal values across columns for those 2 kinds.
- **tests-2**: No test ties the 3 release 2b gates in docs/genome-browser-benchmark-results.json to the docs/performance.md table. Ruling: Park: a missing test, not one that cannot fail - all 22 gates pass at 8868435 - a stale table after a rerun goes unseen.
- **tests-3**: No test caps the 5 entry rows at 94,208 or the worker row at 41,984. check:size compares against the rows, and a task may raise a row. Ruling: Park: a missing test - this fix round pushes the element.js and vue.js rows to 94,208, the cap itself, so the fixer compares every row with 94,208 by hand after check:size - a row raised past the cap passes CI.
- **tests-5**: 'the ideogram draws in the overview of 1 region' reads exportSvg before the non-blocking cytoband read can finish, so it can flake under load. Ruling: Park: a flaky test, not one that cannot fail - add expect.poll on the band rect count when it first flakes - one false CI failure at high load.
- **tests-6**: The ideogram gate's seeded file gives about 20 px per band, so the sub-pixel merge path is never timed. Ruling: Park: add an ungated 20,000-band case and state the band width in performance.md - the 1 ms gate on the 862-row file meets spec L200 - a slow merge path goes unmeasured.
- **tests-11**: The 'soon' helper races createBrowser against 300 ms, so 3 cytoband tests report a blocking read when start-up is slow. Ruling: Park: raise the cap to 5 s when it first flakes - a flaky test with a clear message - one false CI failure at load 26 or more.
- **spec-9**: Global Constraint coverage floors (90/85/90/95) were last measured at Task 1. Later gates ran npm test only. Ruling: Park as a gate: run PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:coverage at the fix head before the PR and record the 4 figures in progress.md - no code to fix - one CI round if a floor fails. Done before the PR: statements 95.8, branches 90.76, functions 95.38, lines 99.06.
- **L-T13-ASK**: Ledger progress.md:71: settle() compares asked (the token) with t (the whole field), so in a multi-token field Enter with an open list shows the error and does not keep the list. Ruling: Park: whether the token or the field is the right key is a design choice - the line is shown either way - a closed list on Enter in multi-token fields.
- **L-PARK-W2**: Wave 2 highlights (progress.md:46): too-large fix names chromSizes (spec-mandated), cytoband fix text duplicated in msg.ts, display-name rule duplicated, 0 matching cytoband rows give no message. Ruling: Park: spec-mandated or refactors with byte cost - no wrong data - a silent plain bar for a file with 0 matching rows.
- **L-PARK-T9**: Task 9 rest (progress.md:56): a region-count change refetches every alignment column, idle cancels by pane, a resize emits 1 loci per changed pane, the boxed message title shrinks to 0 px at 8 regions in 1,180 px, the setTruncated box has no clip, and the size test spy was brief-forced. Ruling: Park: the refetch follows the budget split by design, and the rest are cosmetic or test-only - extra fetches and events only.
- **L-PARK-W3A**: Wave 3a rest (progress.md:71, :69): the delegated click picks by nextSibling order; show-only has no keyboard path but Tab; resolve live() has no stale test; integration fix lines hard-code 8 and 2,400; stale 'at' within 150 ms; no tests for stale caret, quoted or empty token; a picked name with a double quote is not escaped; T24 |0; a bare Error in a test; the refusal reaches both aria-live regions (spec says both show it). Ruling: Park: no reachable wrong data and no 1-region change, and the double announcement is spec-mandated - review again in 2c.
- **L-PARK-W3B**: Wave 3b rest (wave3b-minors.md): beside() dead guards, trackScale signature, Auto pitch literals (P12), keep() reading pane 0 for imported groupings, pan test regex, setState dropping a partly bad locus untested, paintFigure readability, the 2-signal test checking labels only, unread top-level figure fields, echo test load flake, the T25 body-rect width. Ruling: Park: plan-mandated or test-only clean-ups with no failing behavior - review again in 2c.
- **L-PARK-W4**: Wave 4 rest (progress.md:89): a docs test pins source text, the band rect test keys on the light fill, the demo Two regions link acts before createBrowser resolves, the drag test assumes the Genes canvas center is in column 2, the 2b screening test skips the table counts, and the size table worker cells for tasks 6 and 7 are unverified. Ruling: Park: test robustness and demo polish - nothing user-facing in the package - flaky tests on layout change.

### From the re-review of the final-review fixes (8)

- 1-region land keeps a name set by goToHit after a coordinate move on the same contig (seen after a second region opens)
- round centromere ends square when acen rows are under 1 px
- track-view.ts:77 errFor says "the contig"
- genome-browser.md:217 and guide:426 say the locus prop never reads the name index; its first value goes through config.locus, which does
- types.ts:21 wording on unplaced tokens
- genome-browser.md:68 omits the redirect code
- browser.ts:123 ends() runs before a config name locus resolves, so groupContig with a name locus is dropped
- WebKit: first page load after the genome specs times out at 30 s under load 13 to 17 (present at 9dd22c4 too)

## State at the merge

- `npm test`: 155 files, 2,659 tests. Coverage: statements 95.8, branches 90.76, functions 95.38, lines 99.06.
- Playwright: chromium 110 of 110, webkit 109 of 110 (the timeout in the last parked item).
- Benchmark: 22 of 22 gates. 4-region reads 2.73 times (limit 3), 8 regions pan p95 9.8 ms (limit 16), ideogram 0.032 ms per frame (limit 1).
- Node 22 gzip: `index.js` 91,975, `react.js` 93,236, `svelte.js` 93,007, `vue.js` 93,400, `element.js` 93,696, `browser-worker.js` 39,221.
