import {BrowserTrackError,FIX,shq,type ErrorCode} from '../formats/errors';
import {need} from './pane';
/** A message: what happened, why, and the fix with the instruction on line 1 and the command, config line or header line after it. */
export interface Msg{what:string;cause:string;fix:string}
export const line=(m:Msg):string=>`${m.what}: ${m.cause}`;
export const err=(code:ErrorCode,m:Msg,trackId?:string):BrowserTrackError=>new BrowserTrackError(code,line(m),m.fix,trackId);
/** A config value as a message shows it: text in quotes cut at 60 characters, a File by its name, an object as JSON cut at 60 characters. */
const show=(v:unknown):string=>{
  if(typeof v==='string')return JSON.stringify(v.length>60?v.slice(0,60)+'...':v);if(typeof v!=='object'||v===null)return String(v);
  const n=(v as {name?:unknown}).name;if(typeof Blob!=='undefined'&&v instanceof Blob)return typeof n==='string'?`file ${n}`:'a Blob';
  let t:string;try{t=JSON.stringify(v)??String(v);}catch{t=String(v);}return t.length>60?t.slice(0,60)+'...':t;
};
// Each message is its own export, so a bundle keeps only the ones it imports; `MSG` in msgs.ts lists them for the audit.
export const badIdx=(n:number,cause:string,file?:string):Msg=>({what:`${file??'name index'} line ${n}`,cause,fix:'Create the index again with prep, then upload both names files:\ngenome-browser prep -o out <file>'});
export const idxHtml=(file:string,url:string):Msg=>({what:`Name index ${file}`,cause:`the host answered with an HTML page, so ${file} is probably missing`,fix:`Upload ${file} next to ${file.replace(/\.idx$/i,'')}, then check what the host sends:\ncurl -s -r 0-99 ${shq(url)}`});
export const namesUnavailable=(file:string,cause:string):Msg=>({what:`Name search unavailable for ${file}`,cause,fix:'Create both names files again with prep, then upload them together:\ngenome-browser prep -o out <file>'});
export const namesAlone=(file:string):Msg=>({what:file,cause:'a name index is not a track',fix:`Set it as names in the config, or drop it together with its other file (names.tsv.bgz and names.tsv.bgz.idx):\nnames: '${file.replace(/\.idx$/i,'')}'`});
export const badKey=(path:string,value:unknown,accepted:string,example:string):Msg=>({what:path,cause:`${show(value)} is not ${accepted}`,fix:`Set ${path.replace(/[.[].*$/,'')} like this:\n${example}`});
export const badLocus=(path:string,value:unknown):Msg=>({what:path,cause:`${show(value)} is not a locus`,fix:"Write each locus as contig:start-end, like this:\nhighlights: ['chr1:1,000-2,000']"});
export const unknownLocus=(path:string,value:unknown):Msg=>({what:path,cause:`${show(value)} names no contig of this assembly`,fix:"Start the locus with a contig of the assembly, like this:\nhighlights: ['chr1:1,000-2,000']"});
/** The config line that both cytoband messages and the config check show. */
export const CYTO="assembly: { cytobands: 'https://data.example.org/cytoBand.txt.gz' }";
export const cytobandRow=(file:string,line:number,col:number,cause:string):Msg=>({what:`${file} line ${line} column ${col}`,cause,fix:`Give a UCSC cytoBand.txt or cytoBandIdeo.txt, plain or gzip:\n${CYTO}`});
export const cytobandNone=(file:string,contig:string):Msg=>({what:`No row of ${file} is on a contig of the assembly.`,cause:`Its first row names ${contig}, which the assembly does not have.`,fix:`Use the cytoband file of this assembly, or map the names with an alias table:\nassembly: { aliases: 'aliases.txt' }`});
export const cytobandRead=(file:string,cause:string):Msg=>({what:`Ideogram unavailable for ${file}`,cause,fix:`Give a UCSC cytoBand.txt or cytoBandIdeo.txt, plain or gzip:\n${CYTO}`});
export const manyHighlights=(n:number):Msg=>({what:'highlights',cause:`the list has ${n} entries and at most 100 are kept`,fix:"Remove entries until the list holds at most 100:\nhighlights: ['chr1:1,000-2,000', ...]"});
export const metaRead=(file:string,cause:string):Msg=>({what:`Track metadata unavailable for ${file}`,cause,fix:"Give a tab-separated file, plain or gzip, with a header row and the track id in column 1:\ntrackMeta: 'https://data.example.org/tracks.tsv'"});
export const metaLine=(file:string,line:number,cause:string):Msg=>({what:`${file} line ${line}`,cause,fix:"Write one row per track: its id in column 1, then one cell per header column:\ntracks: [{ id: 'tumor-1', url: 'https://data.example.org/tumor-1.bam' }]"});
export const panelLoad=(panel:string,cause:string):Msg=>({what:`${panel} could not load`,cause,fix:'Check the connection to the server that serves the package files, then reload the page and open it again:\ncurl -s -I --max-time 20 https://cdn.example.org/genome-browser/element.js'});
export const saCut=(locus:string):Msg=>({what:`Split read links from ${locus}`,cause:'the window holds more than 4,096 SA segments, so later segments draw no link',fix:'Zoom in, or narrow the reads window:\nvisibilityWindow: 20000'});
export const modsCut=(locus:string):Msg=>({what:`Base modifications from ${locus}`,cause:'the window holds more calls than its share of the 4,000,000-call cap, so reads from there on draw without them',fix:'Zoom in, or narrow the reads window:\nvisibilityWindow: 20000'});
export const modsBad=(file:string,n:number,why:string):Msg=>({what:`${n} ${n===1?'read':'reads'} of ${file}`,cause:`their MM and ML cannot be read (${why}), so they draw without calls`,fix:`Write MM and ML again with the tool that made them, then look at the tags of the first reads:\nsamtools view ${shq(file)} | grep -o -E '(MM|Mm|ML|Ml|MN):[^[:space:]]*' | head -n 30`});
const n3=(n:number)=>String(n).replace(/\B(?=(\d{3})+$)/g,',');
export const bedpeBad=(file:string,n:number,why:string,line?:number):Msg=>({what:`${n3(n)} ${n===1?'row':'rows'} of ${file}`,cause:`cannot be read as BEDPE (${why}), so ${n===1?'it draws':'they draw'} nothing`,fix:`Each row needs chrom1, start1, end1, chrom2, start2, end2, tab-separated, with -1 for an unknown position.${line?` This prints the first one:\n${/\.b?gz$/i.test(file)?`gzip -dc ${shq(file)} | sed -n '${line}p'`:`sed -n '${line}p' ${shq(file)}`}`:''}`});
const SRC="sources: [{ url: 'https://data.example.org/a.bw' }, { url: 'https://data.example.org/b.bw' }]";
export const gtNone=(file:string):Msg=>({what:`Genotypes of ${file}`,cause:'the file has no sample columns, so the track draws its marks only',fix:'Turn genotypes off for this track, or open a VCF with sample columns:\ngenotypes: false'});
export const gtSvg=(file:string,runs:number):Msg=>({what:`Genotypes of ${file}`,cause:`${n3(runs)} cells pass the 200,000 an SVG may hold`,fix:'Export PNG, zoom in or raise the sample height:\nsampleHeight: 4'});
export const gtCap=(file:string,n:number,k:number,j:number):Msg=>({what:`Genotypes of ${file}`,cause:`${n3(n)} calls in ${k} regions pass the limit of 16,777,216 per track, so ${k-j} of ${k} regions draw no rows`,fix:'Zoom in, close a region, or set genotypes to false:\ngenotypes: false'});
const LOC="locus: 'chr1:1,000-2,000 chr5:40,000-41,000'";
export const splitFull=(max:number):Msg=>({what:'Open mate',cause:`${max} regions are open, the most the browser shows`,fix:`Close a region, then open the mate again, or list the loci by hand:\n${LOC}`});
export const splitSingle=(id:string):Msg=>({what:'Open mate',cause:`${id} is a single breakend, which has no mate to open`,fix:`Select a record with a mate, or type the locus of its other side:\n${LOC}`});
export const splitContig=(contig:string):Msg=>({what:'Open mate',cause:`the mate lies on ${contig}, which the assembly does not have`,fix:"Use the assembly the file was called on, or map the names with an alias table:\nassembly: { aliases: 'aliases.txt' }"});
export const splitShown=(name:string,i:number,n:number,locus:string):Msg=>({what:'Open mate',cause:`the mate of ${name} lies in region ${i} of ${n}, ${locus}`,fix:`Press , or . until region ${i} is active, or list the loci by hand:\n${LOC}`});
export const splitNone=():Msg=>({what:'Open mate',cause:'no variant detail is open',fix:`Click a structural variant or a BEDPE row first, or list both loci by hand:\n${LOC}`});
export const splitNarrow=(n:number,w:number):Msg=>({what:'Open mate',cause:`${n} regions need ${need(n)} px and the view is ${w} px wide`,fix:`Close a region, widen the view, or list fewer loci:\n${LOC}`});
export const splitLong=(n:number,len:number):Msg=>({what:'Open mate',cause:`${n} regions need ${n3(len)} characters of locus text, and a link holds 2,400`,fix:`Close a region, or list fewer loci:\n${LOC}`});
export const manySources=(path:string,n:number):Msg=>({what:path,cause:`the list has ${n} sources and the first 64 load`,fix:`Split the files over tracks of at most 64 sources each:\ntracks: [{ name: 'Set 1', ${SRC} }, { name: 'Set 2', sources: [...] }]`});
export const sourceFormat=(path:string,f:string):Msg=>({what:path,cause:`${f} is not a signal format, so this source does not load`,fix:"Give a BigWig or bedGraph file, or set the format of the source:\nsources: [{ url: 'https://data.example.org/a.bedgraph.gz', format: 'bedgraph' }]"});
export const layoutForced=(path:string,l:string,n:number):Msg=>({what:path,cause:`${show(l)} draws at most 12 sources and this track has ${n}, so it draws heatmap`,fix:"Remove layout, or set it to heatmap:\nlayout: 'heatmap'"});
export const sourceFailed=(track:string,k:number,name:string,m:{message:string;fix:string}):Msg=>({what:`${track} source ${k} (${name})`,cause:m.message,fix:m.fix});
export const sourcesMissing=(track:string,names:string[]):Msg=>({what:'Choose file',cause:`the pick lacks ${names.slice(0,3).join(', ')}${names.length>3?` and ${names.length-3} more`:''}, which ${track} needs`,fix:`Choose every file of the track at once, as the session names them:\nsources: [${names.slice(0,3).map(n=>`{ local: ${JSON.stringify(n)} }`).join(', ')}${names.length>3?', ...':''}]`});
export function hicFailure(reason:string):Msg{
  const what='Hi-C contact map could not open';
  if(reason==='source')return {what,cause:'The contact file could not be read.',fix:"Check access and byte ranges on the file host:\ncurl -I -H 'Range: bytes=0-15' https://data.example.org/contacts.hic"};
  if(reason==='module')return {what,cause:'The Hi-C reader module did not load.',fix:"Serve hic.js beside the browser worker or use the standalone script:\nworker: './browser-worker.js'"};
  if(reason==='too-large')return {what,cause:'The contact map exceeds the query limit.',fix:FIX.query};
  const cause=reason==='version'?'This reader supports .hic versions 8 and 9.':reason==='resolution'?'The matrix lacks a base-pair resolution.':'The contact matrix or its index is incomplete or damaged.';
  return {what,cause,fix:"Choose a .hic v8 or v9 file with base-pair bins:\ntracks: [{ url: 'contacts.hic' }]"};
}
/** File paths, digests and record contents stay out of CRAM diagnostics. */
export function cramFailure(reason:string):Msg{
  const what='CRAM reads could not open';
  const message=(cause:string,fix:string):Msg=>({what,cause,fix});
  if(reason==='reference'||reason==='digest')return message(reason==='digest'?'The reference bases or length differ from the assembly used to write this file.':'The matching reference sequence is missing or ambiguous.',"Choose the matching indexed FASTA or 2bit file as the assembly:\nassembly: { sequence: 'reference.2bit' }");
  if(reason==='module')return message('The CRAM reader module did not load.',"Serve cram.js beside the browser worker or use the standalone script:\nworker: './browser-worker.js'");
  if(reason==='index')return message('The CRAI is damaged or does not match the data file.',"Rebuild the index for this file:\nsamtools index reads.cram");
  if(reason==='too-large')return message('A CRAM block or query exceeds the size limit.',FIX.query);
  const codec=reason.startsWith('codec:')?reason.slice(6):'';
  const cause=codec?`This reader does not support ${codec} compression.`:reason==='version'?'This reader supports CRAM 3.0 and 3.1.':reason==='slice'?'The slice needs a single external reference with a verifiable checksum.':reason==='codec'?'This compression method is unsupported.':'The CRAM data is incomplete or failed validation.';
  return message(cause,'Check the original file and convert it to an indexed BAM with its reference:\nsamtools view -T reference.fa -b -o reads.bam reads.cram\nsamtools index reads.bam');
}
