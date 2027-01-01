import {basename,dirname,join} from 'node:path';
import {FIX,fileName,shq,sizeText} from '../formats/errors';
import {line,type Msg} from '../browser/msg';
export class CliError extends Error{constructor(readonly m:Msg){super(line(m));this.name='CliError';}}
export const fmt=(m:Msg):string=>`genome-browser: ${line(m)}${m.fix?`\n${m.fix.split('\n').map(l=>`  ${l}`).join('\n')}`:''}`;
const q=(f:string)=>/^[\w.\/+=@%:,-]+$/.test(f)?f:`'${f.replace(/'/g,`'\\''`)}'`,n0=(n:number)=>n.toLocaleString('en-US');
const DROP:Record<string,string>={'### lines':`grep -c '^###$'`,'##FASTA section':`grep -n '^##FASTA'`,'track lines':`grep -c '^track'`,'browser lines':`grep -c '^browser'`};
/** A command that reads `f`; a gzip input is unpacked first, because grep and sed see only the compressed bytes. */
const on=(cmd:string,f:string,gz?:boolean)=>gz?`gzip -dc ${f} | ${cmd}`:`${cmd} ${f}`;
/** A URL with its user name and password removed. */
export const strip=(u:string)=>{try{const x=new URL(u);x.username='';x.password='';return x.href;}catch{return u;}};
export const href=(u:string,b?:string)=>{try{return new URL(u,b).href;}catch{return u;}};
/** A text cut at 40 characters, for a value quoted from a file. */
export const cut=(s:string)=>s.length>40?`${s.slice(0,40)}...`:s;
/** A name for a message and a shell command: control characters as \uXXXX in the text, $'...' quoting in the command. */
const showCtl=(f:string)=>f.replace(/[\u0000-\u001f\u007f]/g,c=>`\\u${c.charCodeAt(0).toString(16).padStart(4,'0')}`),ansi=(f:string)=>`$'${f.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/[\u0000-\u001f\u007f]/g,c=>`\\x${c.charCodeAt(0).toString(16).padStart(2,'0')}`)}'`;
/** The -h flag every command takes; parseArgs sees it beside the command's own options. */
export const HELP_OPT={help:{type:'boolean',short:'h'}} as const;
/** Help text of one command: a usage line, the summary, one line per flag from the command's options and a description [value name, text, true to print a short flag with no long form] each, then the examples. Tasks 9 and 10 call it for check and import. */
export const helpText=(cmd:string,sum:string,opts:Record<string,{type:string;short?:string}>,desc:Record<string,[string,string,boolean?]>,ex:string[]):string=>{
  const rows=[...Object.entries(opts).map(([k,o])=>{const v=desc[k]?.[0]?` <${desc[k][0]}>`:'';return [desc[k]?.[2]&&o.short?`-${o.short}${v}`:`${o.short?`-${o.short}, `:'    '}--${k}${v}`,desc[k]?.[1]??''];}),['-h, --help','print this text']],w=Math.max(...rows.map(r=>r[0].length));
  return `Usage: genome-browser ${cmd} [options]\n\n${sum}\n\nOptions:\n${rows.map(r=>`  ${r[0].padEnd(w)}  ${r[1]}`).join('\n')}\n\nExamples:\n${ex.map(e=>`  ${e}`).join('\n')}\n`;
};
const OPENS:Record<string,(f:string)=>string>={cram:f=>`Supply a matching assembly sequence and index this file:\nsamtools index ${q(f)}`,bam:f=>`Leave it out of prep and index it:\nsamtools index ${q(f)}`,fasta:f=>`Leave it out of prep and index it:\nsamtools faidx ${q(f)}`};
for(const k of ['bigwig','bigbed','twobit'])OPENS[k]=f=>`Leave it out of prep and add it to the tracks of browser.json:\n"tracks": [${JSON.stringify(f)}]`;
const EX=['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'];
/** CLI messages; each task adds its entries. */
export const M:Record<string,(...a:any[])=>Msg>={
  notCommand:(c:string)=>({what:c,cause:'not a command',fix:`Use one of these commands:\n${[EX[0].replace(' variants.vcf',''),EX[1],EX[2]].join('\n')}`}),
  format:(v:string,o='out',file?:string)=>{
    const open=OPENS[v];if(open)return {what:file??v,cause:`${v} loads in the browser without prep`,fix:open(file??'<file>')};
    return {what:file??v,cause:file?`${v} is not a format prep reads`:'not a format prep reads',fix:`Name one of gff3, gtf, bed, bedgraph or vcf:\ngenome-browser prep --format gff3 -o ${q(o)} ${q(file??'<file>')}`};
  },
  needFormat:(f:string,o='out')=>({what:f,cause:'prep cannot tell the format from the name or the first line',fix:`Name the format:\ngenome-browser prep --format gff3 -o ${q(o)} ${q(f)}`}),
  line:(f:string,n:number,cause:string,gz?:boolean)=>({what:`${f} line ${n0(n)}`,cause,fix:gz?`Look at the line:\n${on(`sed -n '${n}p'`,shq(f),true)}`:FIX.line(f,n)}),
  tooLarge:(f:string,max:number,format:string)=>({what:f,cause:`more than ${sizeText(max)} of text; prep sorts in memory and stops at --max-bytes`,fix:FIX.tooLarge(f,format)}),
  dropped:(f:string,kind:string,n:number,gz?:boolean)=>({what:f,cause:`dropped ${n0(n)} ${n===1?'line':'lines'} (${kind})`,fix:`The output keeps header lines and sorted records only. Count the lines in the input:\n${on(DROP[kind]??`grep -c ''`,q(f),gz)}`}),
  noFile:(f:string)=>({what:f,cause:'no such file',fix:`Check the path, then run prep again:\nls -l ${q(f)}`}),
  noRead:(f:string,code:string,o='out')=>({what:f,cause:code==='EISDIR'?'is a folder':code==='EACCES'||code==='EPERM'?'no permission to read it':`cannot read it (${code})`,fix:code==='EISDIR'?`Name the files inside the folder:\ngenome-browser prep -o ${q(o)} ${q(f.replace(/(.)\/+$/,'$1'))}/<file>`:code==='EACCES'||code==='EPERM'?`Give your user read permission, then run prep again:\nchmod u+r ${q(f)}`:`Check the path, then run prep again:\nls -l ${q(f)}`}),
  badName:(f:string)=>({what:showCtl(f),cause:'the file name holds a tab or a line break; names.tsv.bgz keeps the name in a tab-separated column',fix:`Rename the file, then run prep again:\nmv ${ansi(f)} ${q(f.replace(/[\u0000-\u001f\u007f]/g,'_'))}`}),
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
  ckWhole:(u:string,n?:number)=>({what:u,cause:`the host ignores Range and sends all ${n?sizeText(n):'bytes'}; the browser reads the whole file`,fix:FIX.noRange(u)}),
  ckBig:(u:string,n:number)=>({what:u,cause:`the host ignores Range and sends all ${sizeText(n)}, above the 64 MiB the browser reads whole`,fix:FIX.noRange(u)}),
  ckRange:(u:string,why:string)=>({what:u,cause:why,fix:FIX.noRange(u)}),
  ckRedirect:(u:string,s:number,loc?:string)=>({what:u,cause:`answers ${s} and redirects to ${loc??'another URL'}`,fix:FIX.redirect(u)}),
  ckHttp:(u:string,s:number)=>({what:u,cause:`answers with status ${s}`,fix:FIX.http(u)}),
  ckNet:(u:string,code:string)=>({what:u,cause:`no response (${code})`,fix:`Check the host name, the port and that the server runs:\ncurl -sI ${shq(u)}`}),
  ckOrigin:(u:string,origin:string,seen?:string)=>({what:u,cause:seen===undefined?'sends no Access-Control-Allow-Origin header':`allows origin ${seen} and the page origin is ${origin}`,fix:`${FIX.cors}\nTo check the origin of your page, run:\ngenome-browser check --origin <page origin> ${shq(u)}`}),
  ckExpose:(u:string)=>({what:u,cause:'Access-Control-Expose-Headers does not list Content-Range',fix:FIX.cors}),
  ckStar:(u:string)=>({what:u,cause:'* in Access-Control-Expose-Headers does not apply to requests that send credentials',fix:'List the header names:\nAccess-Control-Expose-Headers: Content-Range, Content-Length'}),
  ckEnc:(u:string,enc:string)=>({what:u,cause:`sends Content-Encoding: ${enc}; byte offsets would point into the decoded bytes`,fix:`Send this file with no Content-Encoding. This must print nothing:\ncurl -s -D - -o /dev/null -r 0-99 -H 'Accept-Encoding: gzip, deflate, br' ${shq(u)} | grep -i '^content-encoding'`}),
  ckGzip:(u:string,big:boolean)=>({what:u,cause:`plain gzip without BGZF blocks; ${big?'the browser cannot read a file this large':'the browser reads the whole file'}`,fix:`Run prep to write a BGZF file and its index:\ngenome-browser prep -o out ${shq(fileName(u))}`}),
  ckNoSamples:(u:string)=>({what:u,cause:'the #CHROM line has no sample columns, so a genotypes track has no rows',fix:'Point the track at the multi-sample VCF, or leave genotypes off for a sites-only file:\ngenome-browser check '+shq(u)}),
  ckNoGT:(u:string)=>({what:u,cause:'the header has no ##FORMAT=<ID=GT line, so the sample columns may hold no calls',fix:'Check that the FORMAT column lists GT, or leave genotypes off:\nbcftools view -h '+shq(fileName(u))+' | grep -c FORMAT=\\<ID=GT'}),
  ckVersion:(u:string)=>({what:u,cause:'only CRAM 3.0 and 3.1 are supported',fix:`Check the file version or convert it to BAM with the matching reference:\nsamtools view -T ref.fa -b -o reads.bam ${shq(fileName(u))}`}),
  ckReference:()=>({what:'assembly',cause:'CRAM tracks need matching reference bases',fix:'Set assembly.sequence to the matching indexed FASTA or 2bit file:\n"assembly": {"sequence": "ref.2bit"}'}),
  ckBam:(u:string)=>({what:u,cause:'a BAM file must be BGZF compressed and this one is not',fix:`Write the BAM again with samtools, which compresses with BGZF:\nsamtools view -b -o fixed.bam ${shq(fileName(u))}`}),
  ckMagic:(u:string,kind:string)=>({what:u,cause:`does not start with the ${kind} signature`,fix:`Check that the file is complete and matches its extension:\n${/^https?:\/\//i.test(u)?`curl -s -r 0-15 ${shq(u)} | xxd`:`cat ${q(u)} | head -c 16 | xxd`}`}),
  ckUnknown:(u:string)=>({what:u,cause:'the suffix names no format, so the format and the index were not checked',fix:`Name the format in the config, or rename the file with a known suffix:\n{"url": ${JSON.stringify(u)}, "format": "bed"}`}),
  ckPre:(u:string,names:string[],hasH:boolean)=>({what:u,cause:`refuses the OPTIONS request that asks to send ${names.join(', ')}${hasH?'':'; only browsers older than Chrome 99, Firefox 117 and Safari 16.0 send it for a byte range'}`,fix:`Answer OPTIONS requests with 204 and this header:\nAccess-Control-Allow-Headers: ${names.join(', ')}`}),
  ckIndex:(u:string,format:string|undefined,big:boolean,req=false)=>({what:u,cause:`no index found; ${big?'the file is above 64 MiB':req?'the browser needs the index of this format':'the browser reads the whole file'}`,fix:format?FIX.noIndex(fileName(u),format):`Name the format in the config, then run check again:\n{"url": ${JSON.stringify(u)}, "format": "bed"}`}),
  ckPreOrigin:(u:string,origin:string,seen:string|undefined,names:string[])=>({what:u,cause:seen===undefined?'answers the OPTIONS request with no Access-Control-Allow-Origin header, so browsers block every request that sends '+names.join(', '):`answers the OPTIONS request with Access-Control-Allow-Origin ${seen} and the page origin is ${origin}`,fix:`Send the CORS headers on the OPTIONS answer too:\nAccess-Control-Allow-Origin: *\nAccess-Control-Allow-Headers: ${names.join(', ')}`}),
  ckPlain:(u:string,format:string|undefined,n:number)=>({what:u,cause:`${format?'plain text':'a table'} of ${sizeText(n)}, above the 64 MiB the browser reads whole`,fix:format?FIX.tooLarge(fileName(u),format):`Keep the table under 64 MiB, then run check again:\ngenome-browser check ${shq(u)}`}),
  ckBadUrl:(u:string)=>({what:u,cause:'is not a URL a browser can resolve',fix:`Write a full http or https URL, or a path that resolves against --base:\n{"url": ${JSON.stringify('https://data.example.org/hg38/'+fileName(u))}}`}),
  ckSigned:(u:string,names:boolean,format:string|undefined)=>({what:u,cause:'the signature in the URL covers one file, so the index answers 401 or 403',fix:`Sign the index file too and give its URL in the config:\n${names?'{"names": {"url": '+JSON.stringify(u)+', "index": "<signed .idx URL>"}}':'{"url": '+JSON.stringify(u)+', "index": "<signed '+(format==='bam'?'.bai':format==='cram'?'.crai':format==='fasta'?'.fai':'.tbi')+' URL>"}'}`}),
  ckIdx:(u:string)=>({what:u,cause:'the names index file is missing',fix:'Write the index again with prep, then upload both names files:\ngenome-browser prep -o out <file>'}),
  ckIdxHtml:(u:string,i:string)=>({what:u,cause:'the host answered with an HTML page for the names index, so it is probably missing',fix:`Upload the .idx file next to the names file, then check what the host sends:\ncurl -s -r 0-99 ${shq(i)}`}),
  ckRel:(u:string)=>({what:u,cause:'is a relative URL and no --base was given',fix:'Pass the folder URL the files were uploaded to:\ngenome-browser check --config browser.json --base https://data.example.org/hg38/'}),
  ckLocal:(f:string,c='ENOENT')=>({what:f,cause:c==='ENOENT'?'no such file (ENOENT)':c==='EISDIR'?'is a folder (EISDIR)':c==='EACCES'||c==='EPERM'?`no permission to read it (${c})`:`cannot read it (${c})`,fix:c==='EISDIR'?`Name a file inside the folder, then run check again:\nls -l ${q(f)}`:c==='EACCES'||c==='EPERM'?`Give your user read permission, then run check again:\nchmod u+r ${q(f)}`:`Check the path, then run check again:\nls -l ${q(f)}`}),
  ckNone:()=>({what:'check',cause:'no URL, path or --config given',fix:'Name at least one URL:\ngenome-browser check https://data.example.org/genes.gff3.gz'}),
  ckHeader:()=>({what:'-H',cause:'needs a header as name: value',fix:"Give a header name, a colon and a value:\ngenome-browser check -H 'Authorization: Bearer <token>' <url>"}),
  ckOrig:(v:string)=>({what:v,cause:'--origin needs an http or https origin',fix:'Give the origin of the page that loads the files:\ngenome-browser check --origin https://example.com <url>'}),
  ckConfig:(f:string,why:string,url:boolean)=>({what:f,cause:why,fix:url?`Check that the URL is public and returns JSON:\ncurl -s ${shq(f)} | python3 -m json.tool`:`Check the path and that the file is JSON:\ncat ${q(f)} | python3 -m json.tool`}),
  ckBase:(v:string)=>({what:v===''?"--base ''":v,cause:'--base needs an http or https URL',fix:'Give the folder URL the files were uploaded to:\ngenome-browser check --config browser.json --base https://data.example.org/hg38/'}),
  ckScheme:(u:string)=>({what:u,cause:'a web page cannot load a local path or a URL that is not http or https',fix:'Upload the file to a web host, then pass its URL:\ngenome-browser check https://data.example.org/<file>'}),
  ckUserinfo:(u:string)=>({what:u,cause:'has a user name or password in the URL; browsers refuse such URLs',fix:`Remove them from the URL and send credentials in a header:\ngenome-browser check -H "Authorization: Bearer <token>" ${shq(u)}`}),
  ckCfgBig:(f:string)=>({what:f,cause:'is above 16 MiB, the most check reads of a config',fix:`Check that it is a browser config and not a data file:\n${/^https?:\/\//i.test(f)?`curl -sI ${shq(f)}`:`ls -l ${q(f)}`}`}),
  imNone:()=>({what:'import',cause:'no config given',fix:'Name the config.json file or its URL:\ngenome-browser import config.json -o browser.json'}),
  imMany:(f:string)=>({what:f,cause:'import reads one config',fix:`Run import once for each config:\ngenome-browser import ${q(f)} -o ${q(f.replace(/(\.json)?$/,'.browser.json'))}`}),
  imUserinfo:(u:string)=>({what:u,cause:'has a user name or password in the URL; Node and browsers refuse such URLs, so import sent no request',fix:`Remove them from the URL, then run import again:\ngenome-browser import ${shq(u)}`}),
  imSlash:(b:string,last:string)=>({what:b,cause:`--base does not end in a slash, so relative paths drop its last part (${last})`,fix:`End the folder URL with a slash, then run import again:\ngenome-browser import --base ${shq(b+'/')} <config.json|url>`}),
  imBase:(v:string)=>({what:v,cause:'--base needs an http or https URL',fix:'Give the URL that relative paths of the config belong to:\ngenome-browser import --base https://data.example.org/jb/ config.json'}),
  imRedirect:(f:string,loc:string,s:number)=>({what:f,cause:`answers ${s} and redirects to ${loc}; import follows no redirect`,fix:`Pass the final URL of the config:\ncurl -s -o /dev/null -w '%{url_effective}\\n' -L ${shq(f)}`}),
  imTimeout:(f:string)=>({what:f,cause:'no answer within 30 seconds',fix:`Check that the host answers, then run import again:\ncurl -sI --max-time 20 ${shq(f)}`}),
  ckAuth:(o:string,u:string)=>({what:o,cause:`not named on the command line, so no -H header was sent to it (${u})`,fix:`To send a header to this host, name its URL on the command line:\ngenome-browser check -H "Authorization: Bearer <token>" ${shq(u)}`}),
  imBig:(f:string)=>({what:f,cause:'is above 16 MiB, the most import reads',fix:`Check that it is a JBrowse config and not a data file:\n${/^https?:\/\//i.test(f)?`curl -sI ${shq(f)}`:`ls -l ${q(f)}`}`}),
  imNothing:(f:string)=>({what:'import',cause:'no track and no sequence were imported; the skipped lines above say why',fix:`Pick another assembly or add tracks that use supported adapters, then run import again:\ngenome-browser import ${q(f)} --assembly <name>`}),
  imConflict:(f:string,input:boolean)=>({what:f,cause:input?'the output file is also an input file':'the file exists',fix:`Choose a new output file${input?'':' or pass --force to replace it'}:\ngenome-browser import <config.json> -o new-browser.json`}),
  sizes:(f:string)=>({what:f,cause:'expected contig names and positive integer lengths in a plain table up to 64 MiB',fix:'Create a size table from the reference index:\ncat ref.fa.fai | cut -f1,2 > chrom.sizes'}),
  lengths:(unknown=false)=>({what:'assembly',cause:unknown?'cannot confirm contig lengths in the first 64 KiB':'no contig lengths in this config',fix:'Set assembly.chromSizes or assembly.sequence in browser.json, or run prep with --chrom-sizes <file>:\n"assembly": {"chromSizes": "chrom.sizes"}'}),
  imWrite:(f:string,why:string)=>({what:f,cause:`cannot write it (${why})`,fix:`Check the folder and its permissions, then run import again:\nls -ld ${q(dirname(f))}`})
};
/** CLI info lines (wrote, next steps); the message audit skips this table. */
export const T:Record<string,(...a:any[])=>string>={
  wrote:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'record':'records'}, ${n0(b)} bytes) and ${x}`,
  imported:(n:number,k:number)=>`imported ${n0(n)} ${n===1?'track':'tracks'}, skipped ${n0(k)} ${k===1?'part':'parts'}`,
  wroteConfig:(f:string,n:number,k:number)=>`wrote ${f} (${n0(n)} ${n===1?'track':'tracks'}, ${n0(k)} skipped ${k===1?'part':'parts'})`,
  wroteNames:(f:string,n:number,b:number,x:string)=>`wrote ${f} (${n0(n)} ${n===1?'name':'names'}, ${n0(b)} bytes) and ${x}`,
  noNames:()=>'no gene names found, so no names index was written; BED needs a name in column 4, GFF3 and GTF need ID, Name or an attribute from --name-attrs',
  next:(o:string)=>`Upload the files in ${o}/ to one folder on your host.\ngenome-browser check --config ${q(`${o}/browser.json`)} --base https://<your-host>/<folder>/`,
  usage:()=>`Usage: genome-browser <command> [options]\n\nCommands:\n  prep    sort, compress and index GFF3, GTF, BED, bedGraph and VCF files\n  check   test that a URL serves byte ranges, CORS headers and its index\n  import  convert a JBrowse 2 config to a browser config\n\nExamples:\n${EX.map(e=>`  ${e}`).join('\n')}\n\nRun genome-browser <command> --help to list its options.\n\nOptions:\n  -h, --help   print this text\n      --debug  print stack traces\n`
};
