export const meta = {
  name: 'r2b-wave',
  description: 'Run one wave of the genome browser 2b plan: implementer, task review and fix rounds per task, then merge parallel lanes',
  phases: [
    { title: 'Implement', detail: 'one implementer per task' },
    { title: 'Review', detail: 'task review and scoped re-reviews' },
    { title: 'Fix', detail: 'fresh fixer per round' },
    { title: 'Merge', detail: 'rebase and fast-forward parallel lanes' },
  ],
}

const A = args
const S = '/Users/nuin/.claude/plugins/cache/claude-plugins-official/superpowers/7.0.2/skills/subagent-driven-development/scripts'
const NODE = 'PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH'
const STYLE = 'No mannered prose. Answer first, short sentences, numbers and names, end on the result.'
const G = A.ws + '/globals.md'
const brief = n => `${A.ws}/task-${n}-brief.md`
const report = n => `${A.ws}/task-${n}-report.md`
const planIn = d => `${d}/docs/superpowers/plans/2026-12-08-genome-browser-r2b.md`
const specIn = d => `${d}/docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md`
let count = 0
function spawn(prompt, opts) {
  if (count >= A.agentCap) throw new Error('agent cap reached')
  count++
  if (!A.model) throw new Error('args.model is required')
  return agent(prompt, Object.assign({ model: A.model }, opts))
}

const IMPL = { type: 'object', properties: {
  status: { type: 'string', enum: ['DONE', 'DONE_WITH_CONCERNS', 'BLOCKED', 'NEEDS_CONTEXT'] },
  base: { type: 'string' }, head: { type: 'string' }, commits: { type: 'array', items: { type: 'string' } },
  tests: { type: 'string' }, sizes: { type: 'string' }, concerns: { type: 'string' } },
  required: ['status', 'base', 'head', 'tests', 'concerns'] }
const FINDING = { type: 'object', properties: {
  id: { type: 'string' }, severity: { type: 'string', enum: ['critical', 'important', 'minor'] },
  planMandated: { type: 'boolean' }, where: { type: 'string' }, what: { type: 'string' }, fix: { type: 'string' } },
  required: ['id', 'severity', 'planMandated', 'where', 'what'] }
const REVIEW = { type: 'object', properties: {
  spec: { type: 'string', enum: ['compliant', 'issues'] }, quality: { type: 'string', enum: ['approved', 'needs_fixes'] },
  findings: { type: 'array', items: FINDING }, cannotVerify: { type: 'array', items: { type: 'string' } }, packagePath: { type: 'string' } },
  required: ['spec', 'quality', 'findings', 'cannotVerify'] }
const FIX = { type: 'object', properties: {
  status: { type: 'string', enum: ['DONE', 'DONE_WITH_CONCERNS', 'BLOCKED'] }, head: { type: 'string' },
  tests: { type: 'string' }, concerns: { type: 'string' } }, required: ['status', 'head', 'tests'] }
const REREVIEW = { type: 'object', properties: {
  verdicts: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, addressed: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['id', 'addressed'] } },
  newBreakage: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string', enum: ['critical', 'important', 'minor'] }, where: { type: 'string' }, what: { type: 'string' }, fix: { type: 'string' } }, required: ['severity', 'where', 'what'] } },
  outOfScope: { type: 'array', items: { type: 'string' } } }, required: ['verdicts', 'newBreakage', 'outOfScope'] }
const MERGE = { type: 'object', properties: {
  ok: { type: 'boolean' }, merged: { type: 'array', items: { type: 'number' } },
  conflicts: { type: 'array', items: { type: 'object', properties: { task: { type: 'number' }, files: { type: 'array', items: { type: 'string' } }, resolution: { type: 'string' } }, required: ['task', 'files', 'resolution'] } },
  head: { type: 'string' }, tests: { type: 'string' }, sizes: { type: 'string' }, notes: { type: 'string' } },
  required: ['ok', 'merged', 'conflicts', 'head', 'tests', 'sizes'] }

function implPrompt(t, lane) {
  const par = lane.dir !== A.feat
  const where = !par ? `The feat worktree ${A.feat} on branch feat/genome-browser-r2b. No other agent edits it while you run.`
    : t.first ? `Your own worktree. Create it first: \`git -C ${A.feat} worktree add ${lane.dir} -b ${lane.branch} feat/genome-browser-r2b\`, then \`cd ${lane.dir} && ${NODE} npm ci --no-audit --no-fund\`. If ${lane.dir} already exists, reuse it on branch ${lane.branch}.`
    : `The worktree ${lane.dir} on branch ${lane.branch}, which holds the earlier task of this lane.${t.rebase ? ` First run \`git -C ${lane.dir} rebase feat/genome-browser-r2b\` so the branch holds the feat commits your task needs; resolve any conflict keeping both sides' intent and say so in the report.` : ''}`
  return [
    `You are implementing Task ${t.n} (${t.title}) of the @nuin/genome-browser release 2b plan: a cytoband ideogram in the overview row and up to 8 regions side by side.`,
    STYLE, '',
    '## Read first',
    `1. ${G}: the plan header. Global Constraints, Review Focus, Shared types, Plan rulings, Order and models with byte shares, and Preflight rulings P1 to P15, which override task text they contradict. Every line binds you.`,
    `2. ${brief(t.n)}: your task. It is your requirements, with the exact values to use verbatim.`,
    `The spec ${specIn(lane.dir)} wins over the plan. Do not read the whole plan file.`, '',
    '## Where you work', where,
    `Record BASE with \`git rev-parse HEAD\` in your working tree before any change (after the rebase, if you run one).`,
    `Prefix every node, npm and npx command with \`${NODE}\` (Node 22.14.0). Playwright: AK_PORT=${4180 + t.n}, in place of any port the brief names, so dev servers in other worktrees do not clash.`, '',
    '## Controller notes', t.notes || 'None.', '',
    '## Your job',
    'Follow the brief step by step: the failing test first, then the code, then the passing run. Run the focused test while iterating. Before committing: full `npm test` once and `npm run check`; when the task grows bytes, `npm run build` and the size commands of Global Constraints, compared with the task ceiling.',
    'Commit with plain messages in the repo style. Never mention Claude or AI in a commit. Never push. Never touch master.',
    'You cannot ask questions mid-run. If a requirement is unclear, take the reading closest to the spec, say so in the report and return DONE_WITH_CONCERNS. If the task cannot be done, return BLOCKED with the specifics.',
    'Do not dispatch subagents of any kind, and never a reviewer: the controller reviews your diff after your report.',
    'Self-review your own diff before reporting: completeness against the brief, names, YAGNI, tests that assert behavior, clean test output.', '',
    '## Report',
    `Write the full report to ${report(t.n)}: what you built, TDD evidence (RED command and failing output, GREEN command and passing output), full suite and check results, measured sizes against the ceiling, files changed, self-review findings, concerns.`,
    'Return the structured result: status, BASE, HEAD after your last commit, commit subjects, one-line test summary, sizes line, concerns.',
  ].join('\n')
}

function reviewPrompt(t, lane, base, head) {
  return [
    `You are reviewing Task ${t.n} (${t.title}) of the @nuin/genome-browser release 2b plan: first whether it matches its requirements, then whether it is well-built. This is a task gate; a whole-branch review comes later.`,
    STYLE, '',
    '## What was requested',
    `Task brief: ${brief(t.n)}.`,
    `Binding constraints: Global Constraints, Shared types, Plan rulings and Preflight rulings P1 to P15 in ${G}. Preflight rulings override task text they contradict. Spec: ${specIn(lane.dir)}.`,
    t.notes ? `Controller notes given to the implementer: ${t.notes}` : '', '',
    '## What the implementer claims',
    `Report: ${report(t.n)}. Treat it, and its design rationales, as unverified claims.`, '',
    '## Diff under review',
    `Generate it: \`bash ${S}/review-package -C ${lane.dir} ${planIn(lane.dir)} ${base} ${head}\`. It prints a file path; read that file once. It holds the commit list, the stat and the full diff with context. Read a changed file separately only when a hunk you must judge is cut off. Inspect code outside the diff only for a concrete named risk, one focused check per risk, and name both. Read-only: do not change the working tree, index, HEAD or branches. Do not dispatch subagents.`, '',
    '## Tests',
    'The implementer ran the tests. Do not re-run the suite. Run one focused test only for a doubt no existing run answers. Warnings or noise in the reported output are findings. Missing or garbled evidence is a finding.', '',
    '## Part 1: spec compliance',
    'Missing requirements, extra features, misunderstood requirements. A requirement you cannot verify from the diff goes in cannotVerify with what the controller should check.', '',
    '## Part 2: quality',
    'Separation of concerns, error handling, duplicated logic, edge cases, tests that verify behavior, the task\'s edge cases, file growth past the plan\'s intent, the dense source style of src/, whole-literal DOM classes, unused exports Knip would flag.', '',
    '## Calibration',
    'critical: breaks behavior or data. important: the task cannot be trusted until fixed (incorrect or fragile behavior, a missed requirement, verbatim duplication of a logic block, swallowed errors, tests that assert nothing). minor: polish and broader coverage. If the plan, brief or a preflight ruling mandates something this rubric calls a defect, report it as important with planMandated true. List every spec issue as a finding too.', '',
    'Return the structured result: spec verdict, quality verdict, findings (ids F1, F2 and on, severity, planMandated, where as file:line, what is wrong and why it matters, the fix), cannotVerify items, package path.',
  ].join('\n')
}

function fixPrompt(t, lane, r, open) {
  return [
    `You are fixing review findings for Task ${t.n} (${t.title}) of the @nuin/genome-browser release 2b plan, fix round ${r} of ${A.maxRounds}. ${r > 1 ? `Implementers have attempted this task ${r} times; you own it now.` : 'A prior implementer built the task; you continue its work.'}`,
    STYLE,
    `Read: ${G} (binding constraints and Preflight rulings), ${brief(t.n)} (requirements), ${report(t.n)} (what was built and tried).`,
    `Work in ${lane.dir} on its current branch. Prefix node, npm and npx with \`${NODE}\`. Playwright: AK_PORT=${4180 + t.n}.`,
    'Findings to fix:',
    ...open.map(f => `- ${f.id} [${f.severity}] ${f.where}: ${f.what}${f.fix ? ' Fix: ' + f.fix : ''}`),
    'Fix each one. If a finding is wrong, or its fix would contradict the brief, a preflight ruling or the spec, change nothing for it and give the file:line evidence in the report.',
    'Re-run the tests that cover the amended code; run full `npm test` and `npm run check` once before the commit. Commit with plain messages; never mention Claude or AI; never push. Do not dispatch subagents.',
    `Append a fix report to ${report(t.n)} under "## Fix round ${r}": the change per finding, the covering tests, the command and its output.`,
    'Return the structured result: status, HEAD after your commit, one-line test summary, concerns.',
  ].join('\n')
}

function rereviewPrompt(t, lane, r, fixBase, head, open) {
  return [
    `You are re-reviewing fix round ${r} of Task ${t.n} (${t.title}) of the @nuin/genome-browser release 2b plan. Verdict each finding and inspect the fix diff, nothing else.`,
    STYLE,
    `Task brief: ${brief(t.n)}. Constraints and Preflight rulings: ${G}. Report, with fix reports at its end: ${report(t.n)} (unverified claims).`,
    'Findings under verification:',
    ...open.map(f => `- ${f.id} [${f.severity}] ${f.where}: ${f.what}`),
    `Generate the fix diff: \`bash ${S}/review-package -C ${lane.dir} ${planIn(lane.dir)} ${fixBase} ${head}\`, and read the printed file once. Read-only on the checkout. Do not dispatch subagents.`,
    'Confirm the fix report names the covering tests and shows their output. Do not re-run the suite; one focused test only for a named doubt.',
    'addressed is true only when the specific defect no longer exists; an attempt is not enough. For a finding the fixer declined with evidence, judge the evidence: addressed is true when the finding was wrong.',
    'newBreakage: problems the fix itself introduced, with severity. outOfScope: issues entirely outside the fix diff; they do not block.',
    'Return the structured result.',
  ].join('\n')
}

function mergePrompt() {
  const m = A.merge
  return [
    'You merge the parallel lane branches of one wave of the @nuin/genome-browser release 2b plan into the feat branch.',
    STYLE,
    `Feat worktree: ${A.feat}, branch feat/genome-browser-r2b. Read ${G}: Global Constraints, Order and models (byte shares and ceilings) and Preflight rulings (P4: the merge step raises size rows).`,
    'Merge order: ' + m.order.map(l => `branch ${l.branch} in worktree ${l.dir} (Tasks ${l.tasks.join(', ')})`).join('; ') + '.',
    'For each branch in order:',
    `1. In its worktree run \`git rebase feat/genome-browser-r2b\`. On a conflict read the briefs of the tasks involved (${A.ws}/task-N-brief.md) and keep the intent of both sides; record each conflict and its resolution. If a conflict cannot be resolved with confidence, run \`git rebase --abort\`, skip that branch and report it.`,
    '2. In that worktree run the test files the lane touched.',
    `3. In ${A.feat}: \`git merge --ff-only <branch>\`.`,
    `After the last merge, in ${A.feat}: full \`npm test\`, \`npm run check\`, \`npm run build\`, then the size commands of Global Constraints. Prefix node, npm and npx with \`${NODE}\`. Compare each row with these ceilings: ${m.ceilings}. Raise a size row only as the Global Constraints rule says, in one commit whose body names each raised row.`,
    'Never push, never touch master, never delete a branch or worktree. Commit messages never mention Claude or AI. Do not dispatch subagents.',
    `Write a merge report to ${A.ws}/merge-wave${A.wave}.md.`,
    'Return the structured result.',
  ].join('\n')
}

async function runTask(t, lane) {
  const out = { n: t.n, ok: false, rounds: 0, open: [], minors: [], planMandated: [], cannotVerify: [], outOfScope: [], concerns: [] }
  try {
    const impl = await spawn(implPrompt(t, lane), { label: `impl:${t.n}`, phase: 'Implement', schema: IMPL })
    if (!impl) { out.error = 'implementer returned nothing'; return out }
    Object.assign(out, { status: impl.status, base: impl.base, head: impl.head, tests: impl.tests, sizes: impl.sizes || '', commits: impl.commits || [] })
    if (impl.concerns) out.concerns.push(impl.concerns)
    if (impl.status === 'BLOCKED' || impl.status === 'NEEDS_CONTEXT') { out.error = impl.status + ': ' + impl.concerns; return out }
    const rev = await spawn(reviewPrompt(t, lane, impl.base, impl.head), { label: `review:${t.n}`, phase: 'Review', schema: REVIEW })
    if (!rev) { out.error = 'reviewer returned nothing'; return out }
    out.spec = rev.spec; out.quality = rev.quality; out.cannotVerify = rev.cannotVerify || []
    const fs = rev.findings || []
    out.minors = fs.filter(f => f.severity === 'minor').map(f => `${f.where}: ${f.what}`)
    out.planMandated = fs.filter(f => f.planMandated && f.severity !== 'minor')
    out.firstReview = fs.filter(f => f.severity !== 'minor').map(f => `${f.id} [${f.severity}] ${f.where}: ${f.what}`)
    let open = fs.filter(f => f.severity !== 'minor' && !f.planMandated)
    let head = impl.head
    for (let r = 1; r <= A.maxRounds && open.length; r++) {
      const fix = await spawn(fixPrompt(t, lane, r, open), { label: `fix:${t.n}.${r}`, phase: 'Fix', schema: FIX })
      if (!fix) { out.error = `fixer ${r} returned nothing`; break }
      if (fix.concerns) out.concerns.push(`round ${r}: ${fix.concerns}`)
      if (fix.status === 'BLOCKED') { out.error = `fixer ${r} blocked: ${fix.concerns}`; break }
      const rr = await spawn(rereviewPrompt(t, lane, r, head, fix.head, open), { label: `rereview:${t.n}.${r}`, phase: 'Review', schema: REREVIEW })
      head = fix.head; out.rounds = r
      if (!rr) { out.error = `re-reviewer ${r} returned nothing`; break }
      const ids = new Set((rr.verdicts || []).filter(v => v.addressed).map(v => v.id))
      const nb = (rr.newBreakage || []).filter(b => b.severity !== 'minor').map((b, i) => Object.assign({}, b, { id: `R${r}.${i + 1}`, planMandated: false }))
      out.minors.push(...(rr.newBreakage || []).filter(b => b.severity === 'minor').map(b => `${b.where}: ${b.what}`))
      out.outOfScope.push(...(rr.outOfScope || []))
      open = open.filter(f => !ids.has(f.id)).concat(nb)
      log(`Task ${t.n} round ${r}: ${open.length} open`)
    }
    out.head = head
    out.open = open.map(f => `${f.id} [${f.severity}] ${f.where}: ${f.what}`)
    out.ok = !out.error && open.length === 0
  } catch (e) { out.error = String((e && e.message) || e) }
  log(`Task ${t.n}: ${out.ok ? 'complete' : 'stopped'} after ${out.rounds} fix rounds`)
  return out
}

const results = []
const gates = {}
for (const t of A.serial) { let res; const p = new Promise(r => { res = r }); gates[t.n] = { p, res } }
const serialLane = { dir: A.feat, branch: 'feat/genome-browser-r2b' }

async function serialChain() {
  for (const t of A.serial) {
    const r = await runTask(t, serialLane)
    results.push(r); gates[t.n].res(r)
    if (!r.ok) { log(`Serial chain stops at Task ${t.n}`); break }
  }
  for (const t of A.serial) gates[t.n].res(null)
}

async function parLane(lane) {
  for (let i = 0; i < lane.tasks.length; i++) {
    const t = Object.assign({ first: i === 0 }, lane.tasks[i])
    if (t.after) {
      const g = await gates[t.after].p
      if (!g || !g.ok) { results.push({ n: t.n, ok: false, error: `prerequisite Task ${t.after} did not complete` }); return }
    }
    const r = await runTask(t, lane)
    results.push(r)
    if (!r.ok) { log(`Lane ${lane.branch} stops at Task ${t.n}`); return }
  }
}

await Promise.all([serialChain(), ...(A.lanes || []).map(parLane)])
let merge = null
if (A.merge && results.every(r => r.ok)) merge = await spawn(mergePrompt(), { label: 'merge', phase: 'Merge', schema: MERGE })
else if (A.merge) log('Merge skipped: a task did not complete')
return { wave: A.wave, agents: count, results: results.sort((a, b) => a.n - b.n), merge }
