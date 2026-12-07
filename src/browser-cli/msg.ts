import {basename,dirname,join} from 'node:path';
import {FIX,sizeText} from '../formats/errors';
import {line,type Msg} from '../browser/msg';
export class CliError extends Error{constructor(readonly m:Msg){super(line(m));this.name='CliError';}}
export const fmt=(m:Msg):string=>`genome-browser: ${line(m)}${m.fix?`\n${m.fix.split('\n').map(l=>`  ${l}`).join('\n')}`:''}`;
const q=(f:string)=>/^[\w.\/+=@%:,-]+$/.test(f)?f:`'${f.replace(/'/g,`'\\''`)}'`,n0=(n:number)=>n.toLocaleString('en-US');
const DROP:Record<string,(f:string)=>string>={'### lines':f=>`grep -c '^###$' ${f}`,'##FASTA section':f=>`grep -n '^##FASTA' ${f}`,'track lines':f=>`grep -c '^track' ${f}`,'browser lines':f=>`grep -c '^browser' ${f}`};
/** The -h flag every command takes; parseArgs sees it beside the command's own options. */
export const HELP_OPT={help:{type:'boolean',short:'h'}} as const;
/** Help text of one command: a usage line, the summary, one line per flag from the command's options and a description [value name, text] each, then the examples. Tasks 9 and 10 call it for check and import. */
export const helpText=(cmd:string,sum:string,opts:Record<string,{type:string;short?:string}>,desc:Record<string,[string,string]>,ex:string[]):string=>{
  const rows=[...Object.entries(opts).map(([k,o])=>[`${o.short?`-${o.short}, `:'    '}--${k}${desc[k]?.[0]?` <${desc[k][0]}>`:''}`,desc[k]?.[1]??'']),['-h, --help','print this text']],w=Math.max(...rows.map(r=>r[0].length));
  return `Usage: genome-browser ${cmd} [options]\n\n${sum}\n\nOptions:\n${rows.map(r=>`  ${r[0].padEnd(w)}  ${r[1]}`).join('\n')}\n\nExamples:\n${ex.map(e=>`  ${e}`).join('\n')}\n`;
};
const OPENS:Record<string,(f:string)=>string>={bam:f=>`Leave it out of prep and index it:\nsamtools index ${q(f)}`,fasta:f=>`Leave it out of prep and index it:\nsamtools faidx ${q(f)}`};
for(const k of ['bigwig','bigbed','twobit'])OPENS[k]=f=>`Leave it out of prep and add it to the tracks of browser.json:\n("tracks": [${JSON.stringify(f)}])`;
const EX=['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'];
/** CLI messages; each task adds its entries. */
export const M:Record<string,(...a:any[])=>Msg>={
  notCommand:(c:string)=>({what:c,cause:'not a command',fix:`Use one of these commands:\n${[EX[0].replace(' variants.vcf',''),EX[1],EX[2]].join('\n')}`}),
  format:(v:string,o='out',file?:string)=>{
    const open=OPENS[v];if(open)return {what:file??v,cause:`${v} loads in the browser without prep`,fix:open(file??'<file>')};
    return {what:file??v,cause:file?`${v} is not a format prep reads`:'not a format prep reads',fix:`Name one of gff3, gtf, bed, bedgraph or vcf:\ngenome-browser prep --format gff3 -o ${q(o)} ${q(file??'<file>')}`};
  },
  needFormat:(f:string,o='out')=>({what:f,cause:'prep cannot tell the format from the name or the first line',fix:`Name the format:\ngenome-browser prep --format gff3 -o ${q(o)} ${q(f)}`}),
  line:(f:string,n:number,cause:string)=>({what:`${f} line ${n0(n)}`,cause,fix:FIX.line(f,n)}),
  tooLarge:(f:string,max:number,format:string)=>({what:f,cause:`more than ${sizeText(max)} of text; prep sorts in memory and stops at --max-bytes`,fix:FIX.tooLarge(f,format)}),
  dropped:(f:string,kind:string,n:number)=>({what:f,cause:`dropped ${n0(n)} ${n===1?'line':'lines'} (${kind})`,fix:`The output keeps header lines and sorted records only. Count the lines in the input:\n${DROP[kind]?.(q(f))??`grep -c '' ${q(f)}`}`}),
  noFile:(f:string)=>({what:f,cause:'no such file',fix:`Check the path, then run prep again:\nls -l ${q(f)}`}),
  noRead:(f:string,code:string,o='out')=>({what:f,cause:code==='EISDIR'?'is a folder':'no permission to read it',fix:code==='EISDIR'?`Name the files inside the folder:\ngenome-browser prep -o ${q(o)} ${q(f.replace(/(.)\/+$/,'$1'))}/<file>`:`Give your user read permission, then run prep again:\nchmod u+r ${q(f)}`}),
  badGzip:(f:string,why:string)=>({what:f,cause:`gzip data ends early or is damaged (${why})`,fix:`Test the file, then copy it again from its source:\ngzip -t ${q(f)}`}),
  option:(cmd:string,e:{code?:string;message:string})=>{
    const a=/^Option '([^']+?)(?: <value>)?' argument is ambiguous/.exec(e.message)?.[1],o=/^Unknown option '([^']+)'/.exec(e.message)?.[1],r=/^Option '([^']+?)(?: <value>)?' (argument missing|does not take an argument)/.exec(e.message);
    return {what:o??a??r?.[1]??cmd,cause:o?`not an option of ${cmd}`:a?'needs a value; the next word starts with -':r?(r[2]==='argument missing'?'needs a value':'takes no value'):e.message.slice(0,80),fix:`Print the options and examples:\ngenome-browser ${cmd} --help`};
  },
  needOut:()=>({what:'-o',cause:'prep needs an output folder',fix:'Name the folder:\ngenome-browser prep -o out genes.gff3'}),
  needInput:()=>({what:'prep',cause:'no input file given',fix:'Name at least one file:\ngenome-browser prep -o out genes.gff3'}),
  maxBytes:(v:string)=>({what:v,cause:'--max-bytes needs a whole number of bytes above 0',fix:'Give the limit in bytes:\ngenome-browser prep --max-bytes 2147483648 -o out <file>'}),
  exists:(f:string)=>({what:f,cause:'the file exists',fix:`Remove it or allow prep to replace it:\ngenome-browser prep --force -o ${q(dirname(f))} <file>`}),
  sameOut:(f:string,a:string,b:string)=>({what:f,cause:`${q(a)} and ${q(b)} would both write this file`,fix:`Rename one input so the output names differ, then run prep again:\nmv ${q(b)} ${q(join(dirname(b),basename(b).replace(/(.)(\.|$)/,'$12$2')))}`}),
  sameIn:(f:string)=>({what:f,cause:'the output file is also an input file',fix:`Write to another folder:\ngenome-browser prep -o out2 ${q(f)}`}),
  cantWrite:(f:string,why:string)=>({what:f,cause:`cannot write it (${why})`,fix:`Check the folder and its permissions, then run prep again:\nls -ld ${q(dirname(f))}`}),
  notYet:(c:string)=>({what:c,cause:'this command is not built into this version',fix:'Upgrade the package, then run it again:\nnpm install @nuin/genome-browser@latest'})
};
/** CLI info lines (wrote, next steps); the message audit skips this table. */
export const T:Record<string,(...a:any[])=>string>={
  wrote:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'record':'records'}, ${n0(b)} bytes) and ${x}`,
  wroteNames:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'name':'names'}, ${n0(b)} bytes) and ${x}`,
  noNames:()=>'no gene names found, so no names index was written; BED needs a name in column 4, GFF3 and GTF need ID, Name or an attribute from --name-attrs',
  next:(o:string)=>`Upload the files in ${o}/ to one folder on your host.\ngenome-browser check --config ${q(`${o}/browser.json`)} --base https://<your-host>/<folder>/`,
  usage:()=>`Usage: genome-browser <command> [options]\n\nCommands:\n  prep    sort, compress and index GFF3, GTF, BED, bedGraph and VCF files\n  check   test that a URL serves byte ranges, CORS headers and its index\n  import  convert a JBrowse 2 config to a browser config\n\nExamples:\n${EX.map(e=>`  ${e}`).join('\n')}\n\nRun genome-browser prep --help to list the options of prep.\n\nOptions:\n  -h, --help  print this text\n      --debug  print stack traces\n`
};
