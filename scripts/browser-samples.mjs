// Only these synthetic files belong in the gallery and its portable copy.
// Serve BGZF as .bgz so the development server preserves the indexed bytes.
const files=['ref.2bit','reads.bam','reads.bam.bai','cram/reads3.1.cram','cram/reads3.1.cram.crai',
  'split/ref.fa','split/ref.fa.fai','split/bnd.vcf.gz','split/bnd.vcf.gz.tbi','split/reads.bam','split/reads.bam.bai'];
export const browserSamples=[
  ['contacts.hic','demo/contacts.hic'],
  ...files.map(f=>[f.replace('.vcf.gz','.vcf.bgz'),'tests/fixtures/browser/'+f]),
  ...['cohort.vcf.bgz','cohort.vcf.bgz.tbi'].map(f=>[f,'demo/public/browser/'+f])
];
