import {dirname} from 'node:path';
import {FIX,sizeText} from '../formats/errors';
import {line,type Msg} from '../browser/msg';
export class CliError extends Error{constructor(readonly m:Msg){super(line(m));this.name='CliError';}}
export const fmt=(m:Msg):string=>`genome-browser: ${line(m)}${m.fix?`\n${m.fix.split('\n').map(l=>`  ${l}`).join('\n')}`:''}`;
const q=(f:string)=>/^[\w.\/+=@%:,-]+$/.test(f)?f:`'${f.replace(/'/g,`'\\''`)}'`,n0=(n:number)=>n.toLocaleString('en-US');
const EX=['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'];
/** CLI messages; each task adds its entries. */
export const M:Record<string,(...a:any[])=>Msg>={
  notCommand:(c:string)=>({what:c,cause:'not a command',fix:`Use one of these commands:\n${[EX[0].replace(' variants.vcf',''),EX[1],EX[2]].join('\n')}`}),
  format:(v:string,o='out')=>({what:v,cause:'not a format prep reads',fix:`Name one of gff3, gtf, bed, bedgraph or vcf:\ngenome-browser prep --format gff3 -o ${q(o)} <file>`}),
  needFormat:(f:string,o='out')=>({what:f,cause:'prep cannot tell the format from the name or the first line',fix:`Name the format:\ngenome-browser prep --format gff3 -o ${q(o)} ${q(f)}`}),
  line:(f:string,n:number,cause:string)=>({what:`${f} line ${n0(n)}`,cause,fix:FIX.line(f,n)}),
  tooLarge:(f:string,max:number,format?:string)=>({what:f,cause:`more than ${sizeText(max)} of text; prep sorts in memory and stops at --max-bytes`,fix:FIX.tooLarge(f,format)}),
  dropped:(f:string,kind:string,n:number)=>({what:f,cause:`dropped ${n0(n)} ${n===1?'line':'lines'} (${kind})`,fix:'No action needed. The output keeps header lines and sorted records only.'}),
  noFile:(f:string)=>({what:f,cause:'no such file',fix:`Check the path, then run prep again:\nls -l ${q(f)}`}),
  noRead:(f:string,code:string)=>({what:f,cause:code==='EISDIR'?'is a folder':'no permission to read it',fix:code==='EISDIR'?'Name the files inside the folder:\ngenome-browser prep -o out <folder>/<file>':`Give your user read permission, then run prep again:\nchmod u+r ${q(f)}`}),
  badGzip:(f:string,why:string)=>({what:f,cause:`gzip data ends early or is damaged (${why})`,fix:`Test the file, then copy it again from its source:\ngzip -t ${q(f)}`}),
  option:(why:string)=>({what:why,cause:'prep does not accept this option or value',fix:'Print the options and examples:\ngenome-browser --help'}),
  needOut:()=>({what:'-o',cause:'prep needs an output folder',fix:'Name the folder:\ngenome-browser prep -o out genes.gff3'}),
  needInput:()=>({what:'prep',cause:'no input file given',fix:'Name at least one file:\ngenome-browser prep -o out genes.gff3'}),
  maxBytes:(v:string)=>({what:v,cause:'--max-bytes needs a whole number of bytes above 0',fix:'Give the limit in bytes:\ngenome-browser prep --max-bytes 2147483648 -o out <file>'}),
  exists:(f:string)=>({what:f,cause:'the file exists',fix:`Remove it or allow prep to replace it:\ngenome-browser prep --force -o ${q(dirname(f))} <file>`}),
  sameOut:(f:string,a:string,b:string)=>({what:f,cause:`${q(a)} and ${q(b)} would both write this file`,fix:'Rename one input so the output names differ, then run prep again.'}),
  sameIn:(f:string)=>({what:f,cause:'the output file is also an input file',fix:`Write to another folder:\ngenome-browser prep -o out2 ${q(f)}`}),
  cantWrite:(f:string,why:string)=>({what:f,cause:`cannot write it (${why})`,fix:`Check the folder and its permissions, then run prep again:\nls -ld ${q(dirname(f))}`}),
  notYet:(c:string)=>({what:c,cause:'this command is not built into this version',fix:'Upgrade the package, then run it again:\nnpm install @nuin/genome-browser@latest'})
};
/** CLI info lines (wrote, next steps); the message audit skips this table. */
export const T:Record<string,(...a:any[])=>string>={
  wrote:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'record':'records'}, ${n0(b)} bytes) and ${x}`,
  wroteNames:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'name':'names'}, ${n0(b)} bytes) and ${x}`,
  next:(o:string)=>`Upload the files in ${o}/ to one folder on your host.\ngenome-browser check --config ${q(`${o}/browser.json`)} --base https://<your-host>/<folder>/`,
  usage:()=>`Usage: genome-browser <command> [options]\n\nCommands:\n  prep    sort, compress and index GFF3, GTF, BED, bedGraph and VCF files\n  check   test that a URL serves byte ranges, CORS headers and its index\n  import  convert a JBrowse 2 config to a browser config\n\nExamples:\n${EX.map(e=>`  ${e}`).join('\n')}\n\nOptions:\n  -h, --help  print this text\n      --debug  print stack traces\n`
};
