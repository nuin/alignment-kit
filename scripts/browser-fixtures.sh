#!/usr/bin/env bash
# Rebuilds the genome browser fixtures: scripts/browser-fixtures.sh [test|demo|bench|r2a|reads|mods|svs|arcs|links|split|gt|cohort] <outdir>
# Needs node, samtools, bcftools, bgzip, tabix and the UCSC tools faToTwoBit, twoBitToFa, bedGraphToBigWig, bigWigToBedGraph, bedToBigBed, bigBedToBed.
set -euo pipefail
export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH" LC_ALL=C
mode=${1:?usage: browser-fixtures.sh [test|demo|bench|r2a|reads|mods|svs|arcs|links|split|gt|cohort] <outdir>}; out=${2:?usage: browser-fixtures.sh [test|demo|bench|r2a|reads|mods|svs|arcs|links|split|gt|cohort] <outdir>}
need="node samtools bcftools bgzip tabix faToTwoBit twoBitToFa bedGraphToBigWig bigWigToBedGraph bedToBigBed bigBedToBed"; [ "$mode" = r2a ] && need="node bgzip tabix"; { [ "$mode" = reads ] || [ "$mode" = mods ]; } && need="node samtools"; [ "$mode" = svs ] && need="node bgzip tabix bcftools"; [ "$mode" = arcs ] && need="node bgzip tabix"; [ "$mode" = gt ] && need="node bgzip tabix bcftools"; [ "$mode" = cohort ] && need="node bgzip tabix"; [ "$mode" = split ] && need="node samtools bgzip tabix bcftools"; [ "$mode" = links ] && need="node samtools bgzip tabix"
for t in $need; do command -v "$t" >/dev/null || { echo "missing tool: $t" >&2; exit 1; }; done
root=$(cd "$(dirname "$0")/.." && pwd); flag=; [ "$mode" = test ] || flag=--$mode
mkdir -p "$out"; out=$(cd "$out" && pwd)
if [ "$mode" = reads ]; then
  # reads fixture: the generator reads the test reference; BAM without @PG, sorted, BAI; depth tables for the 3 planted sites
  node "$root/scripts/browser-fixtures.mjs" "$out" --reads "$root/tests/fixtures/browser/ref.fa"
  cd "$out"
  samtools view --no-PG -b -o reads.unsorted.bam reads.sam; samtools sort --no-PG -o reads.bam reads.unsorted.bam; rm reads.unsorted.bam
  samtools index reads.bam
  shasum -a 256 reads.sam > expected/sam.sha256
  samtools depth -a -g SECONDARY -r chr1:2951-3050 reads.bam > expected/depth-snv.txt
  samtools depth -a -g SECONDARY -r chr1:5951-6050 reads.bam > expected/depth-ins.txt
  samtools depth -a -g SECONDARY -r chr1:8951-9064 reads.bam > expected/depth-del.txt
  rm reads.sam
  exit 0
fi
if [ "$mode" = mods ]; then
  # base modification fixture: BAM without @PG, sorted, BAI; mpileup of the modified bases for the cross-check
  node "$root/scripts/browser-fixtures.mjs" "$out" --mods "$root/tests/fixtures/browser/ref.fa"
  cd "$out"; mkdir -p expected
  for b in mods mods-other; do
    samtools view --no-PG -b -o "$b.unsorted.bam" "$b.sam"; samtools sort --no-PG -o "$b.bam" "$b.unsorted.bam"; rm "$b.unsorted.bam"
    samtools index "$b.bam"
  done
  shasum -a 256 mods.sam mods-other.sam > expected/sam.sha256
  samtools mpileup -M --no-output-ins-mods -B -Q 0 -A --output-QNAME -f "$root/tests/fixtures/browser/ref.fa" mods.bam > expected/mpileup.txt
  rm mods.sam mods-other.sam
  exit 0
fi
if [ "$mode" = arcs ]; then
  # arcs bench fixture: bgzip and tabix of the 2 VCFs, and the BEDPE mirrored (each row as given and with the anchors swapped), sorted and indexed
  node "$root/scripts/browser-fixtures.mjs" "$out" --arcs
  cd "$out"
  for f in arcs arcs-dense; do bgzip -c "$f.vcf" > "$f.vcf.gz" && tabix -f -p vcf "$f.vcf.gz"; done
  awk -F'\t' -v OFS='\t' '/^(#|track|browser)/{next} $1!="."&&$2>=0{print} $4!="."&&$5>=0{t=$1;$1=$4;$4=t;t=$2;$2=$5;$5=t;t=$3;$3=$6;$6=t;if(NF>=10){t=$9;$9=$10;$10=t}print}' arcs.bedpe | sort -k1,1 -k2,2n | bgzip > arcs.bedpe.gz && tabix -f -p bed arcs.bedpe.gz
  exit 0
fi
if [ "$mode" = links ]; then
  # links bench fixture: bgzip and tabix of the 3 VCFs, the 2 BAMs sorted without @PG and indexed; links.json is written last, so the bench guard keys on it
  node "$root/scripts/browser-fixtures.mjs" "$out" --links
  cd "$out"
  for f in cross cross10 split; do bgzip -c "$f.vcf" > "$f.vcf.gz" && tabix -f -p vcf "$f.vcf.gz"; done
  for b in links sa; do
    samtools view --no-PG -b -o "$b.unsorted.bam" "$b.sam"; samtools sort --no-PG -o "$b.bam" "$b.unsorted.bam"; rm "$b.unsorted.bam" "$b.sam"
    samtools index "$b.bam"
  done
  mv links.meta links.json
  exit 0
fi
if [ "$mode" = split ]; then
  # split view fixture: BAMs without @PG (sorted by samtools in the @SQ order of each SAM), VCFs and BEDPE with tabix, and the samtools, bcftools and tabix texts the tests compare with
  node "$root/scripts/browser-fixtures.mjs" "$out" --split
  cd "$out"
  samtools faidx ref.fa
  for b in reads rev; do
    samtools view --no-PG -b -o "$b.unsorted.bam" "$b.sam"; samtools sort --no-PG -o "$b.bam" "$b.unsorted.bam"; rm "$b.unsorted.bam"
    samtools index "$b.bam"
  done
  for f in bnd svs; do bgzip -c "$f.vcf" > "$f.vcf.gz" && tabix -f -p vcf "$f.vcf.gz"; done
  bgzip -c pairs.bedpe > pairs.bedpe.gz && tabix -f -p bed pairs.bedpe.gz
  samtools view reads.bam > reads.view.txt
  for f in bnd svs; do bcftools query -f '%CHROM\t%POS\t%ID\t%REF\t%ALT\t%INFO/SVTYPE\t%INFO/END\t%INFO/SVLEN\t%INFO/MATEID\t%INFO/EVENT\t%INFO/CIPOS\t%INFO/CIEND\n' "$f.vcf.gz" > "$f.query.txt"; done
  : > windows.txt
  node -e "for(const w of JSON.parse(require('fs').readFileSync('planted.json','utf8')).windows)console.log(w.file+' '+w.locus)" | while read -r f x; do echo "## $f $x" >> windows.txt; tabix "$f" "$x" >> windows.txt; done
  rm -f *.sam *.vcf *.bedpe
  exit 0
fi
if [ "$mode" = cohort ]; then
  # demo cohort: 300 samples, GT only; renamed .bgz because Vite serves .gz with Content-Encoding
  node "$root/scripts/browser-fixtures.mjs" "$out" --cohort
  cd "$out"
  bgzip -c cohort.vcf > cohort.vcf.bgz && tabix -f -p vcf cohort.vcf.bgz && rm cohort.vcf
  exit 0
fi
if [ "$mode" = gt ]; then
  # sample call fixtures. Each candidate row of gt.vcf runs through bcftools query; a row it rejects or prints with other text moves to odd.vcf.
  node "$root/scripts/browser-fixtures.mjs" "$out" --gt
  cd "$out"; w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
  grep '^#' gt.cand.vcf > "$w/h"; : > gt.moved; n=0
  while IFS= read -r line; do
    n=$((n+1)); id=$(printf '%s' "$line" | cut -f3); want=$(sed -n "${n}p" gt.cand.exp); { cat "$w/h"; printf '%s\n' "$line"; } > "$w/row.vcf"
    if got=$(bcftools query -f '[%GT\t]\n' "$w/row.vcf" 2>/dev/null); then
      [ "$want" = '*' ] && continue
      [ "$(printf '%s' "$got" | tr '\t' ',')" = "$want" ] || printf '%s\trewrote\n' "$id" >> gt.moved
    else printf '%s\trejected\n' "$id" >> gt.moved; fi
  done < <(grep -v '^#' gt.cand.vcf)
  node "$root/scripts/browser-fixtures.mjs" "$out" --gtfin
  bgzip -c gt.vcf > gt.vcf.gz && tabix -f -p vcf gt.vcf.gz
  bgzip -f cohort.vcf && tabix -f -p vcf cohort.vcf.gz
  bcftools query -f '[%POS\t%SAMPLE\t%GT\n]' gt.vcf.gz > gt.query.txt
  bcftools query -r "$(node -e "console.log(JSON.parse(require('fs').readFileSync('cohort.queried','utf8')).map(p=>'chr1:'+p).join(','))")" -f '[%POS\t%SAMPLE\t%GT\n]' cohort.vcf.gz > cohort.query.txt
  # the GT keyword set holds the keywords this bcftools accepts and that select samples of gt.vcf.gz
  : > classes.txt
  for k in ref alt mis hom het hap partial RR RA AR AA; do
    bcftools query -i "GT=\"$k\"" -f '[%SAMPLE\n]' gt.vcf.gz > "$w/k" 2>/dev/null || continue
    [ -s "$w/k" ] || continue
    { echo "## $k"; cat "$w/k"; } >> classes.txt
  done
  rm -f gt.cand.vcf gt.cand.exp gt.moved cohort.queried cohort.spanning
  exit 0
fi
if [ "$mode" = svs ]; then
  # structural variant fixture: bgzip and tabix of the VCF, the BEDPE and its mirror (spec recipe over the well-formed rows), bcftools text and tabix output of 6 windows
  node "$root/scripts/browser-fixtures.mjs" "$out" --svs
  cd "$out"
  bgzip -c svs.vcf > svs.vcf.gz && tabix -f -p vcf svs.vcf.gz
  bgzip -c svs.bedpe > svs.bedpe.gz && tabix -f -S 1 -p bed svs.bedpe.gz # -S 1: tabix rejects the track line, which is line 1
  awk -F'\t' '/^(#|track|browser)/||NF>=6&&$5<=$6' svs.bedpe | awk -F'\t' -v OFS='\t' '/^(#|track|browser)/{next} $1!="."&&$2>=0{print} $4!="."&&$5>=0{t=$1;$1=$4;$4=t;t=$2;$2=$5;$5=t;t=$3;$3=$6;$6=t;if(NF>=10){t=$9;$9=$10;$10=t}print}' | sort -k1,1 -k2,2n | bgzip > svs.mirror.bedpe.gz && tabix -f -p bed svs.mirror.bedpe.gz
  bcftools query -f '%CHROM\t%POS\t%ID\t%REF\t%ALT\t%INFO/SVTYPE\t%INFO/END\t%INFO/SVLEN\t%INFO/MATEID\t%INFO/CIPOS\t%INFO/CIEND\t%INFO/IMPRECISE\n' svs.vcf.gz > svs.query.txt
  : > svs.windows.txt
  for x in $(node -e "console.log(JSON.parse(require('fs').readFileSync('planted.json','utf8')).windows.join(' '))"); do
    for f in svs.vcf.gz svs.bedpe.gz svs.mirror.bedpe.gz; do echo "## $f $x" >> svs.windows.txt; tabix "$f" "$x" >> svs.windows.txt; done
  done
  exit 0
fi
node "$root/scripts/browser-fixtures.mjs" "$out" $flag
cd "$out"
if [ "$mode" = r2a ]; then
  # release 2a: sorted text in prep order and htslib query output. Contig rank: VCF ##contig order, else first appearance.
  mkdir -p expected; w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
  for f in unsorted.gff3 unsorted.gtf unsorted.bed unsorted.bedgraph unsorted.vcf long.vcf long.bed noheader.txt; do
    case $f in *.gff3|*.gtf|noheader.txt) k=5;; *) k=3;; esac
    : > "$w/h"; : > "$w/d"
    tr -d '\r' < "$f" | sed '1s/^\xEF\xBB\xBF//' | awk -F'\t' -v OFS='\t' -v h="$w/h" -v d="$w/d" '
      /^##FASTA/{exit} /^###/||/^track /||/^browser /{next}
      /^##contig=<ID=/{id=$0; sub(/^##contig=<ID=/,"",id); sub(/[,>].*/,"",id); if(!(id in r))r[id]=n++}
      /^#/{print > h; next}
      {if(!($1 in r))r[$1]=n++; print r[$1],$0 > d}'
    { cat "$w/h"; sort -s -t"$(printf '\t')" -k1,1n -k"$k","$k"n "$w/d" | cut -f2-; } > "expected/sorted-$f.txt"
    case $f in *.gff3|*.gtf|noheader.txt) p=gff;; *.vcf) p=vcf;; *) p=bed;; esac
    case $f in noheader.txt) continue;; esac
    cp "expected/sorted-$f.txt" "$w/$f"; bgzip -f "$w/$f"
    case $f in long.*) tabix -f -C -p $p "$w/$f.gz"; regs="chrL:599999990-600100010";; *) tabix -f -p $p "$w/$f.gz"; regs="chr1:1-40000 chr1:5001-6000 chr2:1-12000 chrX:1-5000";; esac
    for r in $regs; do
      tabix -l "$w/$f.gz" | grep -qx "${r%%:*}" || continue
      tabix "$w/$f.gz" "$r" > "expected/tabix-$f-${r/:/_}.txt"
    done
  done
  exit 0
fi
# BAM: no @PG lines, so the headers carry no local paths
for b in reads amp; do
  samtools view --no-PG -b -o "$b.unsorted.bam" "$b.sam"
  samtools sort --no-PG -o "$b.bam" "$b.unsorted.bam"; rm "$b.unsorted.bam"
  samtools index "$b.bam"; samtools index -c "$b.bam"
done
# VCF: bgzip with TBI and CSI indexes
bgzip -kf variants.vcf; tabix -f -p vcf variants.vcf.gz; tabix -f -C -p vcf variants.vcf.gz
# GFF3, GTF, BED and bedGraph are written sorted by the generator
for f in genes.gff3:gff genes.gtf:gff blocks.bed:bed bed3.bed:bed signal.bedgraph:bed; do bgzip -kf "${f%%:*}"; tabix -f -p "${f##*:}" "${f%%:*}.gz"; done
# gzip copies of the CRLF text, plain gzip without a name or time
if [ "$mode" = test ]; then for f in crlf.bed crlf.gff3 crlf.gtf crlf.vcf crlf.bedgraph; do gzip -nc "$f" > "$f.gz"; done; bgzip -c crlf.vcf > crlf.vcf.bgz; tabix -f -p vcf crlf.vcf.bgz; fi
# FASTA: bgzip with .gzi, .fai for both, 2bit v0 and v1
bgzip -i -kf ref.fa; samtools faidx ref.fa.gz; samtools faidx ref.fa
faToTwoBit ref.fa ref.2bit; faToTwoBit -long ref.fa ref.long.2bit
bedGraphToBigWig signal.bedgraph chrom.sizes signal.bw
bedToBigBed -tab -as=extra.as -type=bed12+2 extra.bed chrom.sizes extra.bb
if [ "$mode" = test ]; then
  mkdir -p expected
  samtools view --no-PG -H reads.bam > expected/reads.header.txt
  samtools view reads.bam chr1:5001-6000 > expected/reads.chr1_5001-6000.txt
  samtools depth -a -g SECONDARY -r chr1:5001-6000 reads.bam > expected/depth.reads.txt
  # this window holds reads with 0x4, 0x100, 0x200, 0x400 and 0x800
  samtools depth -a -g SECONDARY -r chr1:6001-7200 reads.bam > expected/depth.reads.flagged.txt
  samtools depth -a -g SECONDARY -r chr1:10001-12000 amp.bam > expected/depth.amp.txt
  bcftools query -f '%CHROM\t%POS\t%REF\t%ALT\t%QUAL\t%FILTER\t%INFO/END\n' variants.vcf.gz > expected/vcf.query.txt
  tabix variants.vcf.gz 1:1-6000 > expected/variants.1_1-6000.txt
  tabix genes.gff3.gz chr1:1-3000 > expected/genes.gff3.chr1_1-3000.txt
  tabix genes.gtf.gz chr1:1-3000 > expected/genes.gtf.chr1_1-3000.txt
  tabix blocks.bed.gz chr1:1-5000 > expected/blocks.chr1_1-5000.txt
  tabix signal.bedgraph.gz chr1:1-2000 > expected/signal.chr1_1-2000.txt
  bigWigToBedGraph signal.bw expected/signal.bw.txt
  bigBedToBed extra.bb expected/extra.bb.txt
  twoBitToFa -seq=chr1 -start=1000 -end=1300 ref.2bit expected/ref.v0.chr1_1000-1300.txt
  twoBitToFa -seq=chr1 -start=1000 -end=1300 ref.long.2bit expected/ref.v1.chr1_1000-1300.txt
  samtools faidx ref.fa.gz chr2:100-400 > expected/ref.gz.chr2_100-400.txt
  shasum -a 256 reads.sam amp.sam > expected/sam.sha256
  # a 600 Mb contig: samtools index -c writes a depth-6 CSI (min_shift 14) for it, and one read crosses 2^29
  s=ACGTTGCAACGGATCCTTAGACGTTGCAACGGATCCTTAGACGTTGCAAC
  { printf '@HD\tVN:1.6\tSO:coordinate\n@SQ\tSN:big\tLN:600000000\n@SQ\tSN:chr2\tLN:12000\n'
    for r in a:1000 b:268435440 c:536870890 d:536870913 e:590000000; do printf '%s\t0\tbig\t%s\t60\t50M\t*\t0\t0\t%s\t*\tNM:i:0\n' "${r%%:*}" "${r##*:}" "$s"; done
    printf 'f\t0\tchr2\t500\t60\t50M\t*\t0\t0\t%s\t*\tNM:i:0\n' "$s"; } > big.sam
  samtools view --no-PG -b -o big.bam big.sam; samtools index -c big.bam; rm big.sam
  for r in 1-600000000 536870900-536870912 536870913-536870920 589999990-590000100 268435456-268435456; do samtools view big.bam "big:$r" > "expected/big.big_$r.txt"; done
fi
# demo: keep what the demo page opens. Vite serves .gz with Content-Encoding, which breaks BGZF, so the bgzip files are renamed .bgz.
# prep --bgz writes genes and variants with their indexes and the gene-name index; Sample B is the reads generator run on the demo reference
if [ "$mode" = demo ]; then
  (cd "$root" && npm run build:packages > /dev/null)
  d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
  node "$root/packages/genome-browser/bin/genome-browser.mjs" prep --bgz --force -o "$d/prep" genes.gff3 variants.vcf > /dev/null
  node "$root/scripts/browser-fixtures.mjs" "$d/reads" --reads "$out/ref.fa"
  samtools view --no-PG -b -o "$d/b.unsorted.bam" "$d/reads/reads.sam"; samtools sort --no-PG -o "$d/sample-b.bam" "$d/b.unsorted.bam"; samtools index "$d/sample-b.bam"
  mv "$d"/prep/{genes.gff3.bgz,genes.gff3.bgz.tbi,variants.vcf.bgz,variants.vcf.bgz.tbi,names.tsv.bgz,names.tsv.bgz.idx} .; mv "$d/sample-b.bam" "$d/sample-b.bam.bai" .
  for f in *; do case "$f" in ref.2bit|genes.gff3.bgz|genes.gff3.bgz.tbi|variants.vcf.bgz|variants.vcf.bgz.tbi|names.tsv.bgz|names.tsv.bgz.idx|reads.bam|reads.bam.bai|sample-b.bam|sample-b.bam.bai|signal.bw|cytobands.txt) ;; *) rm -f "$f";; esac; done
fi
# the SAM inputs are large and fully described by their hashes
rm -f reads.sam amp.sam
