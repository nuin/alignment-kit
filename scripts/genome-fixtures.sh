#!/usr/bin/env bash
# Rebuilds tests/fixtures/genome with bgzip, tabix, bcftools, samtools and mosdepth. Deterministic: no timestamps in the outputs.
set -euo pipefail
cd "$(dirname "$0")/.."
out=tests/fixtures/genome; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"; rm -f "$out"/*
printf 'chr1\t900\t1100\tt1\nchr1\t1900\t2100\tt2\nchr1\t3000\t3200\tt3\nchr2\t100\t300\tt4\n' > "$out/targets.bed"
# two tiny BAMs: n reads of 50 bp spread over each target; s2 has about 0.4 times the depth of s1
mkbam() { # name reads-per-target-list
  local name=$1; shift
  { printf '@HD\tVN:1.6\tSO:coordinate\n@SQ\tSN:chr1\tLN:5000\n@SQ\tSN:chr2\tLN:3000\n'
    awk -v name="$name" -v ns="$*" 'BEGIN{split(ns,n," ");sq="ACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTAC";ql=sq;gsub(/./,"I",ql)} {k=NR;s=$2;e=$3;for(i=0;i<n[k];i++){p=s+1+int(i*(e-s-50)/n[k]);printf "%s_%d_%d\t0\t%s\t%d\t60\t50M\t*\t0\t0\t%s\t%s\n",name,k,i,$1,p,sq,ql}}' "$out/targets.bed"
  } > "$tmp/$name.sam"
  samtools view -b -o "$tmp/$name.bam" "$tmp/$name.sam"; samtools index "$tmp/$name.bam"
  (cd "$tmp" && mosdepth -n --by "$OLDPWD/$out/targets.bed" --thresholds 10,20 "$name" "$name.bam")
  cp "$tmp/$name.regions.bed.gz" "$tmp/$name.thresholds.bed.gz" "$out/"
}
mkbam s1 100 120 20 48
mkbam s2 50 40 8 12
# plain single-member gzip of the s1 regions
bgzip -dc "$out/s1.regions.bed.gz" | gzip -n > "$out/plain.bed.gz"
# about 170 KB of BED text: three BGZF data blocks (no zero padding, htslib reads leading zeros as octal)
awk 'BEGIN{for(i=0;i<7000;i++)printf "chr1\t%d\t%d\tr%05d\n",i*10,i*10+5,i}' | bgzip > "$out/blocks3.bed.gz"
tabix -p bed "$out/blocks3.bed.gz"
# small joint VCF
{ printf '##fileformat=VCFv4.2\n##contig=<ID=chr1,length=5000>\n##contig=<ID=chr2,length=3000>\n'
  printf '##FILTER=<ID=LowQual,Description="Low quality">\n##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">\n##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Depth">\n'
  printf '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\ts2\n'
  printf 'chr1\t500\t.\tA\tC\t50\tPASS\t.\tGT:DP\t0/1:30\t0/0:12\n'
  printf 'chr1\t1000\trs1\tG\tT\t50\tPASS\t.\tGT:DP\t1/1:28\t0/1:11\n'
  printf 'chr1\t1500\t.\tC\tA,G\t50\tPASS\t.\tGT:DP\t1/2:33\t0/0:9\n'
  printf 'chr1\t2000\t.\tT\tG\t20\tLowQual\t.\tGT:DP\t0/1:20\t./.:0\n'
  printf 'chr1\t2500\t.\tA\tG\t50\tPASS\t.\tGT:DP\t0/0:25\t0/1:14\n'
  printf 'chr2\t150\t.\tA\tT\t50\tPASS\t.\tGT:DP\t0|1:22\t1|1:10\n'
  printf 'chr2\t250\t.\tG\tA\t50\tPASS\t.\tGT:DP\t0/0:21\t0/0:10\n'
} > "$tmp/small.vcf"
# larger VCF: 6,000 records on chr1 and 3,000 on chr2, pseudo-random genotypes, many BGZF blocks
awk 'function r(){x=(x*1103515245+12345)%2147483648; return int(x/65536)%3}
  BEGIN{x=7; print "##fileformat=VCFv4.2\n##contig=<ID=chr1,length=100000>\n##contig=<ID=chr2,length=100000>\n##FORMAT=<ID=GT,Number=1,Type=String,Description=\"Genotype\">";
  print "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\ts2";
  split("0/0 0/1 1/1",g," ");
  for(i=1;i<=6000;i++)printf "chr1\t%d\t.\tA\tC\t50\tPASS\tDP=%d\tGT\t%s\t%s\n",i*10,i%97,g[r()+1],g[r()+1];
  for(i=1;i<=3000;i++)printf "chr2\t%d\t.\tA\tC\t50\tPASS\tDP=%d\tGT\t%s\t%s\n",i*10,i%89,g[r()+1],g[r()+1]}' > "$tmp/multi.vcf"
for v in small multi; do
  bgzip -c "$tmp/$v.vcf" > "$out/$v.vcf.gz"
  tabix -p vcf "$out/$v.vcf.gz"
  tabix -C -p vcf -f "$out/$v.vcf.gz"
done
ls -l "$out"
