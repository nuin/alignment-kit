import {line,type Msg} from '../browser/msg';
export class CliError extends Error{constructor(readonly m:Msg){super(line(m));this.name='CliError';}}
export const fmt=(m:Msg):string=>`genome-browser: ${line(m)}${m.fix?`\n${m.fix.split('\n').map(l=>`  ${l}`).join('\n')}`:''}`;
const EX=['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'];
/** CLI messages; each task adds its entries. */
export const M:Record<string,(...a:any[])=>Msg>={
  notCommand:(c:string)=>({what:c,cause:'not a command',fix:`Use one of these commands:\n${[EX[0].replace(' variants.vcf',''),EX[1],EX[2]].join('\n')}`}),
  notYet:(c:string)=>({what:c,cause:'this command is not built into this version',fix:'Upgrade the package, then run it again:\nnpm install @nuin/genome-browser@latest'})
};
/** CLI info lines (wrote, next steps); the message audit skips this table. */
export const T:Record<string,(...a:any[])=>string>={
  usage:()=>`Usage: genome-browser <command> [options]\n\nCommands:\n  prep    sort, compress and index GFF3, GTF, BED, bedGraph and VCF files\n  check   test that a URL serves byte ranges, CORS headers and its index\n  import  convert a JBrowse 2 config to a browser config\n\nExamples:\n${EX.map(e=>`  ${e}`).join('\n')}\n\nOptions:\n  -h, --help  print this text\n      --debug  print stack traces\n`
};
