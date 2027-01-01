#!/usr/bin/env bash
# Synthetic BAM and reference from scripts/browser-fixtures.sh. Keep paths out of @SQ.
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
write_cram_fixture() {
  local version=$1 source=$2 file=$3
  samtools view --no-PG -T ref.fa -O cram,version=$version "$source" > "$temp/raw.cram"
  samtools view --no-PG -H "$temp/raw.cram" | sed 's|UR:.*|UR:https://reference.invalid/ref.fa|' > "$temp/header"
  samtools reheader -P "$temp/header" "$temp/raw.cram" > "$file"
  samtools index "$file"
  samtools quickcheck "$file"
}
# Keep the full BAM control for 3.1 and two windows for 3.0.
samtools view --no-PG -b -o "$temp/windows.bam" reads.bam chr1:1-8000 chr2:3751-3810
write_cram_fixture 3.0 "$temp/windows.bam" cram/reads3.0.cram
write_cram_fixture 3.1 reads.bam cram/reads3.1.cram
# Four bases extend beyond chr1. The slice checksum covers only its last six bases.
cat > "$temp/edge.sam" <<'EOF'
@HD	VN:1.6	SO:coordinate
@SQ	SN:chr1	LN:40000
read	0	chr1	39995	60	10M	*	0	0	ACCGTTNNNN	IIIIIIIIII
EOF
write_cram_fixture 3.1 "$temp/edge.sam" cram/edge.cram
