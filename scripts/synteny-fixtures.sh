#!/usr/bin/env bash
# Rebuilds demo/public/synteny from syntheticPair(1) with the package's own prep command. Run npm run build first. Deterministic: no timestamps in the outputs.
set -euo pipefail
cd "$(dirname "$0")/.."
out=demo/public/synteny; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"
cat > "$tmp/gen.ts" <<'J'
import { syntheticPair } from '__ROOT__/demo/synteny-fixtures';
import { writeFileSync } from 'node:fs';
const p = syntheticPair(1), o = process.argv[2];
for (const [n, t] of [['pair.paf', p.paf], ['target.fai', p.targetFai], ['query.fai', p.queryFai], ['target.bed', p.targetBed], ['query.bed', p.queryBed]]) writeFileSync(`${o}/${n}`, t);
J
sed -i.bak "s|__ROOT__|$PWD|" "$tmp/gen.ts"
npx esbuild --bundle --platform=node --format=esm --outfile="$tmp/gen.mjs" --log-level=error "$tmp/gen.ts"
node "$tmp/gen.mjs" "$out"
node bin/msa-canvas.mjs synteny prep "$out/pair.paf" -o "$out/pair.syn" --target-fai "$out/target.fai" --query-fai "$out/query.fai" --keep-cigar --name-target "Synthetic target" --name-query "Synthetic query"
ls -l "$out"
