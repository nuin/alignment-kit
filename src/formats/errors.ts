export type ErrorCode='cors'|'no-range'|'redirect'|'no-index'|'too-large'|'contig'|'format'|'http';
export class BrowserTrackError extends Error{
  readonly code:ErrorCode;readonly fix:string;trackId?:string;
  constructor(code:ErrorCode,message:string,fix:string,trackId?:string){super(message);this.name='BrowserTrackError';this.code=code;this.fix=fix;this.trackId=trackId;}
}
export const isAbort=(e:unknown):boolean=>typeof e==='object'&&e!==null&&(e as {name?:string}).name==='AbortError';
export const abortError=():Error=>new DOMException('The operation was aborted.','AbortError');
/** A URL or file name as one word of a POSIX shell command: inside single quotes, with each `'` written `'\''`. */
export const shq=(s:string):string=>`'${s.replace(/'/g,`'\\''`)}'`;
/** The file name of an input for messages and commands: the last path part of a URL without its query, a File's name, else `<file>`. */
export const fileName=(x:unknown):string=>{
  if(typeof x==='string'||x instanceof URL){const p=String(x).replace(/[?#].*$/,'').replace(/\/+$/,''),l=p.slice(p.lastIndexOf('/')+1);try{return decodeURIComponent(l)||p;}catch{return l||p;}}
  const n=(x as {name?:unknown}|null)?.name;return typeof n==='string'&&n?n:'<file>';
};
const curl=(u:string)=>`curl -s -o /dev/null -w '%{http_code}\\n' -r 0-99 ${shq(u)}`;
const TBX:Record<string,string>={vcf:'vcf',gff3:'gff',gff:'gff',gtf:'gff',bed:'bed',bedgraph:'bed',bedpe:'bed'};
/** Fix texts. One with a command holds the instruction on line 1 and the command on the lines after it; the others are one line. Commands are for a POSIX shell, quote every URL and file name, and prefill no guessed value. */
export const FIX={
  cors:'Send these headers from the file host:\nAccess-Control-Allow-Origin: *\nAccess-Control-Allow-Headers: Range\nAccess-Control-Expose-Headers: Content-Range, Content-Length',
  noRange:(url:string)=>`Turn on byte ranges on the host. This must print 206:\n${curl(url)}`,
  redirect:(url:string)=>`Use the final URL. This prints it:\ncurl -s -o /dev/null -L -r 0-99 -w '%{url_effective}\\n' ${shq(url)}`,
  http:(url:string)=>`Check that the URL is public and that its signature has not expired. This must print 206:\n${curl(url)}`,
  /** `format` is bam, fasta, or a tabix text format; any other gives the instruction without a command. */
  noIndex:(file:string,format?:string)=>{const f=shq(file),c=format==='bam'||format==='cram'?`samtools index ${f}`:format==='fasta'?`samtools faidx ${f}`:format&&TBX[format]?`tabix -p ${TBX[format]} ${f}`:'';return `Create one next to the file:${c&&'\n'+c}`;},
  /** A plain text file above the cap for files without an index. Each command keeps header lines first, splits on tabs and sorts in the C locale. */
  tooLarge:(file:string,format?:string)=>{
    // A gzip input is unpacked beside itself first (VCF aside: bcftools reads gzip), and the result is named .bgz so the input stays.
    const gz=/\.b?gz$/i.test(file),st=gz?file.replace(/\.b?gz$/i,''):file,k=format?TBX[format]:undefined,in0=shq(file),f=shq(st),z=shq(st+(gz?'.bgz':'.gz')),pre=gz?`gzip -dk ${in0} && `:'';
    const c=k==='gff'?`${pre}(grep '^#' ${f}; grep -v '^#' ${f} | LC_ALL=C sort -t$'\\t' -k1,1 -k4,4n) | bgzip > ${z} && tabix -p gff ${z}`:k==='vcf'?`bcftools sort -Oz -o ${z} ${in0} && tabix -p vcf ${z}`:k==='bed'?`${pre}LC_ALL=C sort -k1,1 -k2,2n ${f} | bgzip > ${z} && tabix -p bed ${z}`:'';
    return `Compress and index it:${c&&'\n'+c}`;
  },
  /** A query, a record or an index past a cap. */
  query:'Zoom in, or ask for a smaller region.',
  /** The placeholder stays as text: a picked contig could draw another chromosome's records. `table` gives one tab-separated line for an alias file. */
  contig:(name:string,file:string,table=false)=>`Add the name this file uses for ${name} to the assembly aliases:\n${table?`${name}\t<contig name in ${file}>`:`assembly: { aliases: { ${name}: ['<contig name in ${file}>'] } }`}`,
  format:'Check that the file is complete and matches its extension; re-create it with the standard tool if it was cut short.',
  line:(file:string,n:number)=>`Look at the line:\nsed -n '${n}p' ${shq(file)}`
};
/** `<file> starts with contigs <first 5>.` */
export const startsWith=(file:string,names:Iterable<string>):string=>{const f:string[]=[];for(const n of names){if(f.length>=5)break;f.push(n);}return `${file} starts with contigs ${f.join(', ')}.`;};
/** The error of a query for a contig the file lacks. `data` is the reader's input. */
export const noContig=(name:string,data:unknown,names:Iterable<string>):BrowserTrackError=>{const f=fileName(data);return new BrowserTrackError('contig',`No contig named ${name}. ${startsWith(f,names)}`,FIX.contig(name,f));};
const sig=(n:number)=>String(+n.toPrecision(3));
/** A byte count with 3 significant digits in GiB, MiB or KiB (`212 MiB`, `4.1 GiB`), in bytes below 1 KiB. */
export const sizeText=(n:number):string=>n>=1073741824?`${sig(n/1073741824)} GiB`:n>=1048576?`${sig(n/1048576)} MiB`:n>=1024?`${sig(n/1024)} KiB`:`${n} bytes`;
