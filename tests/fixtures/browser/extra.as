table extraBed
"BED12 plus two fields"
(
string chrom;"Chromosome"
uint chromStart;"Start"
uint chromEnd;"End"
string name;"Name"
uint score;"Score"
char[1] strand;"Strand"
uint thickStart;"Thick start"
uint thickEnd;"Thick end"
uint reserved;"Item RGB"
int blockCount;"Block count"
int[blockCount] blockSizes;"Block sizes"
int[blockCount] chromStarts;"Block starts"
string geneName;"Gene"
lstring note;"Note"
)
