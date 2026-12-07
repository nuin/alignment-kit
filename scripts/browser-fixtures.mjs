// Writes the text inputs of the genome browser fixtures. Deterministic: seeded PRNG, no timestamps.
// usage: node scripts/browser-fixtures.mjs <outdir> [--demo|--bench|--r2a]
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
const args=process.argv.slice(2),out=args.find(a=>!a.startsWith('--')),mode=args.includes('--bench')?'bench':args.includes('--demo')?'demo':'test';
if(!out){console.error('usage: browser-fixtures.mjs <outdir> [--demo|--bench|--r2a]');process.exit(2)}
const P={test:{len:[40000,12000],cov:20,amp:1000,genes:[8,3],snv:40,bins:100},demo:{len:[200000,60000],cov:8,amp:300,genes:[40,12],snv:400,bins:200},bench:{len:[30000,12000],cov:100,amp:10000,genes:[8,3],snv:200,bins:100}}[mode];
const names=['chr1','chr2'],L=Object.fromEntries(names.map((n,i)=>[n,P.len[i]]));
let st=20261205>>>0;
const rnd=()=>{st=(st+0x6D2B79F5)>>>0;let t=st;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
const ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=s=>s[Math.floor(rnd()*s.length)];
mkdirSync(out,{recursive:true});
const w=(f,s)=>writeFileSync(join(out,f),s),sortBy=(a,k)=>a.map((x,i)=>[x,i]).sort((p,q)=>k(p[0])-k(q[0])||p[1]-q[1]).map(p=>p[0]);
const B='ACGT';
if(args.includes('--r2a')){
  // release 2a: unsorted inputs for prep. Seed 20261206, contigs chr1 40000, chr2 12000, chrX and chrY 5000, chrL for the CSI cases.
  st=20261206>>>0;
  const nl=(a,e='\n')=>a.join(e)+e,t=(...f)=>f.join('\t'),g=(c,ty,s,e,sd,at,ph='.')=>t(c,'synth',ty,s,e,'.',sd,ph,at);
  const dna=n=>Array.from({length:n},()=>B[ri(0,3)]).join(''),long201='N'.repeat(1)+'x'.repeat(200);
  const gl=[
    g('chr2','gene',3000,4000,'+','ID=g2;Name=GENE2'),
    g('chr1','exon',5100,5300,'+','ID=ex1;Parent=t1,t2'),
    g('chr1','gene',5000,6000,'+','ID=g1;Name=GENE1;Alias=AL1,AL2'),
    g('chr1','mRNA',5100,5900,'+','ID=t1;Parent=g1'),
    g('chr1','mRNA',5100,5800,'+','ID=t2;Parent=g1'),
    '###',
    g('chr1','CDS',5500,5700,'+','ID=cds1;Parent=t1','2'),
    g('chr1','CDS',5120,5200,'+','ID=cds1;Parent=t1','0'),
    g('chr1','CDS',5300,5400,'+','ID=cds1;Parent=t1','1'),
    g('chrX','gene',1000,2000,'+','ID=shoxX;Name=SHOX'),
    g('chrY','gene',1000,2000,'+','ID=shoxY;Name=SHOX'),
    g('chr1','gene',10000,11000,'-','ID=gene:ENSG00000000001;Name=GENE1'),
    g('chr1','mRNA',10000,11000,'-','ID=transcript:ENST00000000001;Parent=gene:ENSG00000000001'),
    '###',
    g('chr2','gene',3000,4000,'-','ID=dup1;Name=DUPNAME'),
    g('chr1','gene',20000,21000,'-','ID=dup1;Name=DUPNAME'),
    g('chr1','exon',20000,20300,'-','ID=rs1;Parent=dup1'),
    g('chr1','gene',30000,31000,'+','ID=g3;Name=A%2CB'),
    g('chr1','gene',32000,33000,'+',`ID=g4;Name=${long201}`),
    g('chr1','gene',34000,35000,'+','ID=g5;Name=\u{1D538}BC'),
    g('chrY','gene',3000,3500,'-','ID=g6;Name=YONLY'),
    '##FASTA','>chr1',dna(30)
  ],gh=['##gff-version 3','##sequence-region chr1 1 40000'];
  w('unsorted.gff3','﻿'+nl([...gh,...gl],'\r\n'));
  const plain=nl([...gh,...gl],'\r\n'),cut=plain.indexOf('###\r\n')+5;
  w('multi.gff3.gz',Buffer.concat([gzipSync(plain.slice(0,cut),{level:9}),gzipSync(plain.slice(cut),{level:9})]));
  const ga=(g1,t1,gn,tn)=>`gene_id "${g1}"; transcript_id "${t1}";`+(gn?` gene_name "${gn}"; transcript_name "${tn}";`:'');
  const gt=(c,ty,s,e,sd,at)=>g(c,ty,s,e,sd,at,ty==='CDS'?'0':'.');
  w('unsorted.gtf',nl([
    gt('chr1','exon',2000,2200,'+',ga('GA','TA1','ALPHA','ALPHA-201')),
    gt('chr2','exon',500,700,'-',ga('GB','TB1')),
    gt('chr1','exon',2400,2600,'+',ga('GA','TA1','ALPHA','ALPHA-201')),
    gt('chr2','exon',900,1100,'-',ga('GB','TB1')),
    gt('chr1','CDS',2050,2200,'+',ga('GA','TA1','ALPHA','ALPHA-201')),
    gt('chr1','exon',2000,2300,'+',ga('GA','TA2','ALPHA','ALPHA-202')),
    gt('chr2','CDS',950,1100,'-',ga('GB','TB1')),
    gt('chr2','exon',1500,1700,'-',ga('GB','TB2'))
  ]));
  w('unsorted.bed',nl(['track name=r2a useScore=1','browser position chr1:1-2000',
    t('chr2',3000,3400,'b2',100,'-'),t('chr1',9000,9500,'b1',500,'+'),t('chr1',100,400,'.',0,'+'),t('chrX',10,60,'bx',900,'-'),t('chr1',9000,9200,'b1b',800,'+'),t('chr1',39000,39800,'b9',50,'-')]));
  w('unsorted.bedgraph',nl([t('chr2',500,600,'1.5'),t('chr1',2000,2100,'-0.5'),t('chr1',0,100,'2.25'),t('chrX',100,200,'0.75'),t('chr1',5000,5500,'3'),t('chr2',0,500,'0.1')]));
  const vh=['##fileformat=VCFv4.2','##contig=<ID=chr2,length=12000>','##contig=<ID=chr1,length=40000>','##INFO=<ID=END,Number=1,Type=Integer,Description="End position">','##INFO=<ID=SVLEN,Number=.,Type=Integer,Description="SV length">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  const vr=(c,p,id,r,a,i)=>t(c,p,id,r,a,'50','PASS',i);
  w('unsorted.vcf',nl([...vh,vr('chr1',5200,'s2','A','C','DP=10'),vr('chr2',300,'s3','G','T','DP=12'),vr('chr1',100,'s1','C','G','DP=8'),vr('chr1',6000,'del','T','<DEL>','SVTYPE=DEL;END=6500'),vr('chr2',100,'s4','T','A','DP=9'),vr('chr1',8000,'dup','A','<DUP>','SVTYPE=DUP;SVLEN=600'),vr('chr1',5200,'s2b','A','G','DP=11')]));
  w('long.vcf',nl([...vh.slice(0,1),'##contig=<ID=chrL,length=700000000>',...vh.slice(3),vr('chrL',600000000,'l1','A','C','DP=5'),vr('chrL',600100000,'l2','G','T','DP=6')]));
  w('long.bed',nl([t('chrL',599999999,600000050,'l1',0,'+'),t('chrL',600099999,600100050,'l2',0,'-')]));
  w('noheader.txt',nl([g('chr1','gene',100,900,'+','ID=n1;Name=NOHEAD1'),g('chr1','gene',50,80,'-','ID=n0;Name=NOHEAD0'),g('chr2','gene',20,40,'+','ID=n2;Name=NOHEAD2')]));
  process.exit(0);
}
const ci=n=>names.indexOf(n);
// reference: uppercase bases, lowercase runs, N runs after half the contig (the variant sites sit before it)
const ref={};
for(const n of names){
  const len=L[n],a=Array.from({length:len},()=>B[ri(0,3)]);
  for(let k=0;k<Math.round(len/2000);k++){const s=ri(0,len-300),e=s+ri(20,200);for(let i=s;i<e&&i<len;i++)a[i]=a[i].toLowerCase()}
  for(let k=0;k<3;k++){const s=ri(Math.floor(len/2),len-400),e=s+ri(50,300);for(let i=s;i<e;i++)a[i]='N'}
  ref[n]=a.join('');
}
w('ref.fa',names.map(n=>`>${n}\n`+ref[n].match(/.{1,60}/g).join('\n')+'\n').join(''));
w('chrom.sizes',names.map(n=>`${n}\t${L[n]}\n`).join(''));
w('aliases.txt','chr1\t1\nchr2\t2\n');
const U=Object.fromEntries(names.map(n=>[n,ref[n].toUpperCase()]));
// gene models
const genes=[];
names.forEach((n,c)=>{
  const k=P.genes[c],slot=Math.floor((L[n]-1000)/k);
  for(let g=0;g<k;g++){
    const id=`${n}g${g}`,S=500+g*slot,strand=g%2?'-':'+',gl=Math.min(slot-300,ri(1800,3200)),E=S+gl,tx=[],ex=[];
    if(c===0&&g===0){
      const e=[[S,S+300],[S+600,S+900],[S+1200,S+1500],[S+800,S+1000]];
      ex.push({id:'e1',s:e[0][0],e:e[0][1],par:['t1','t2']},{id:'e2',s:e[1][0],e:e[1][1],par:['t1']},{id:'e3',s:e[2][0],e:e[2][1],par:['t1']},{id:'e4',s:e[3][0],e:e[3][1],par:['t2']});
      tx.push({id:'t1',cds:[{id:'cds1',s:S+50,e:S+300},{id:'cds1',s:S+600,e:S+900},{id:'cds1',s:S+1200,e:S+1400}]},{id:'t2',cds:[{id:'cds2',s:S+100,e:S+300},{id:'cds2',s:S+800,e:S+1000}]});
      for(const t of tx)t.cds.sort((a,b)=>a.s-b.s);
    }else{
      const t=`${id}.t1`,es=[[S,S+300],[S+700,S+1000],[S+1400,E]];
      es.forEach((x,i)=>ex.push({id:`${t}.e${i+1}`,s:x[0],e:x[1],par:[t]}));
      tx.push({id:t,cds:es.map((x,i)=>({id:`${t}.cds${i+1}`,s:i?x[0]:x[0]+40,e:i===2?x[1]-40:x[1]}))});
    }
    genes.push({id,chr:n,s:S,e:E,strand,name:`GENE${c+1}_${g}`,tx,ex});
  }
});
const phase=(t,strand)=>{let cum=0;const o=strand==='-'?[...t.cds].reverse():t.cds,ph=new Map;o.forEach(c=>{ph.set(c,(3-cum%3)%3);cum+=c.e-c.s+1});return c=>ph.get(c)};
const gff=[];
for(const g of genes){
  gff.push([g.chr,g.s,0,`${g.chr}\tsynth\tgene\t${g.s}\t${g.e}\t.\t${g.strand}\t.\tID=${g.id};Name=${g.name}`]);
  for(const t of g.tx){
    const ts=Math.min(...g.ex.filter(x=>x.par.includes(t.id)).map(x=>x.s)),te=Math.max(...g.ex.filter(x=>x.par.includes(t.id)).map(x=>x.e)),ph=phase(t,g.strand);
    gff.push([g.chr,ts,1,`${g.chr}\tsynth\tmRNA\t${ts}\t${te}\t.\t${g.strand}\t.\tID=${t.id};Parent=${g.id};Name=${t.id}`]);
    for(const c of t.cds)gff.push([g.chr,c.s,3,`${g.chr}\tsynth\tCDS\t${c.s}\t${c.e}\t.\t${g.strand}\t${ph(c)}\tID=${c.id};Parent=${t.id}`]);
  }
  for(const x of g.ex)gff.push([g.chr,x.s,2,`${g.chr}\tsynth\texon\t${x.s}\t${x.e}\t.\t${g.strand}\t.\tID=${x.id};Parent=${x.par.join(',')}`]);
}
// a Parent cycle A to B to A on chr2
gff.push(['chr2',100,0,'chr2\tsynth\tregion\t100\t200\t.\t.\t.\tID=A;Parent=B'],['chr2',100,0,'chr2\tsynth\tregion\t100\t200\t.\t.\t.\tID=B;Parent=A']);
const gk=r=>ci(r[0])*1e9+r[1]*10+r[2];
w('genes.gff3','##gff-version 3\n'+sortBy(gff,gk).map(r=>r[3]).join('\n')+'\n');
const gtf=[];
for(const g of genes)for(const t of g.tx){
  const at=`gene_id "${g.id}"; transcript_id "${t.id}"; gene_name "${g.name}";`,ph=phase(t,g.strand),ln=(f,s,e,p)=>`${g.chr}\tsynth\t${f}\t${s}\t${e}\t.\t${g.strand}\t${p}\t${at}`;
  for(const x of g.ex.filter(x=>x.par.includes(t.id)))gtf.push([g.chr,x.s,1,ln('exon',x.s,x.e,'.')]);
  for(const c of t.cds)gtf.push([g.chr,c.s,2,ln('CDS',c.s,c.e,ph(c))]);
  const cs=t.cds[0],ce=t.cds[t.cds.length-1],f=g.strand==='+';
  gtf.push([g.chr,f?cs.s:ce.e-2,3,ln('start_codon',f?cs.s:ce.e-2,f?cs.s+2:ce.e,0)],[g.chr,f?ce.e-2:cs.s,3,ln('stop_codon',f?ce.e-2:cs.s,f?ce.e:cs.s+2,0)]);
}
w('genes.gtf',sortBy(gtf,gk).map(r=>r[3]).join('\n')+'\n');
// BED12 with thick fields, BED3, and BED12+2 for BigBed
const bed12=[],bed3=[],extra=[];
for(const n of names){
  const k=Math.round(P.genes[ci(n)]*1.5),slot=Math.floor((L[n]-1000)/k);
  for(let i=0;i<k;i++){
    const s=200+i*slot,nb=ri(1,4),sz=[],st2=[];let o=0;
    for(let b=0;b<nb;b++){const l=ri(50,200);sz.push(l);st2.push(o);o+=l+ri(40,300)}
    const e=s+st2[nb-1]+sz[nb-1],ts=s+ri(0,30),te=e-ri(0,30),str=pick('+-'),name=`${n}_b${i}`,sc=ri(0,1000),rgb=pick(['0,0,0','200,30,30','30,120,200']);
    const row=[n,s,e,name,sc,str,ts,te,rgb,nb,sz.join(',')+',',st2.join(',')+','];
    bed12.push(row.join('\t'));extra.push([...row,`G${i}`,`note ${n} ${i}`].join('\t'));
    if(i%2===0)bed3.push([n,s,e].join('\t'));
  }
}
w('blocks.bed',bed12.join('\n')+'\n');w('bed3.bed',bed3.join('\n')+'\n');w('extra.bed',extra.join('\n')+'\n');
w('extra.as',`table extraBed\n"BED12 plus two fields"\n(\nstring chrom;"Chromosome"\nuint chromStart;"Start"\nuint chromEnd;"End"\nstring name;"Name"\nuint score;"Score"\nchar[1] strand;"Strand"\nuint thickStart;"Thick start"\nuint thickEnd;"Thick end"\nuint reserved;"Item RGB"\nint blockCount;"Block count"\nint[blockCount] blockSizes;"Block sizes"\nint[blockCount] chromStarts;"Block starts"\nstring geneName;"Gene"\nlstring note;"Note"\n)\n`);
// bedGraph with negative values, bins of P.bins bp, 10 percent gaps
const bg=[];
for(const n of names)for(let s=0,i=0;s<L[n];s+=P.bins,i++){if(rnd()<0.1)continue;const v=Math.sin(i/9)*2+(rnd()-0.5)*1.5;bg.push(`${n}\t${s}\t${Math.min(s+P.bins,L[n])}\t${v.toFixed(3)}`)}
w('signal.bedgraph',bg.join('\n')+'\n');
// VCF: contigs named 1 and 2, one record per variant kind plus random SNVs
const vr=[],at=(c,p,l=1)=>U[c].substr(p-1,l),other=b=>pick([...B].filter(x=>x!==b));
const add=(c,p,id,ref2,alt,q,f,info)=>vr.push([c,p,[c==='chr1'?'1':'2',p,id,ref2,alt,q,f,info].join('\t')]);
const r1=p=>at('chr1',p);
add('chr1',1000,'snv1',r1(1000),other(r1(1000)),'60','PASS','DP=30;AF=0.25');
add('chr1',2000,'mnv1',r1(2000)+at('chr1',2001),other(r1(2000))+other(at('chr1',2001)),'55','PASS','DP=28;AF=0.5');
add('chr1',3000,'ins1',r1(3000),r1(3000)+'GTA','40','PASS','DP=25;AF=0.1');
add('chr1',4000,'del1',at('chr1',4000,4),r1(4000),'45','PASS','DP=22;AF=0.3');
const m=r1(5000);add('chr1',5000,'multi1',m,[...B].filter(x=>x!==m).slice(0,2).join(','),'70','LowQual','DP=35;AF=0.2,0.1');
add('chr1',6000,'del2',r1(6000),'<DEL>','.','PASS','SVTYPE=DEL;END=6500;SVLEN=-500');
add('chr1',8000,'dup1',r1(8000),'<DUP>','.','PASS','SVTYPE=DUP;SVLEN=600');
add('chr1',9000,'ins2',r1(9000),'<INS>','.','PASS','SVTYPE=INS;SVLEN=120');
add('chr1',10000,'bnd1',r1(10000),`${r1(10000)}]2:3000]`,'.','PASS','SVTYPE=BND;MATEID=bnd2');
add('chr2',3000,'bnd2',at('chr2',3000),`${at('chr2',3000)}]1:10000]`,'.','PASS','SVTYPE=BND;MATEID=bnd1');
const used=new Set(vr.map(v=>v[0]+v[1]));
for(const n of names){for(let k=0;k<P.snv;k++){const p=ri(100,Math.floor(L[n]/2)-100);if(p%1000===0||used.has(n+p)||at(n,p)==='N')continue;used.add(n+p);add(n,p,'.',at(n,p),other(at(n,p)),pick(['30','50','80','.']),pick(['PASS','PASS','PASS','LowQual']),`DP=${ri(5,60)};AF=${(ri(1,99)/100).toFixed(2)}`)}}
w('variants.vcf',['##fileformat=VCFv4.2',...names.map(n=>`##contig=<ID=${n==='chr1'?1:2},length=${L[n]}>`),'##FILTER=<ID=LowQual,Description="Low quality">','##INFO=<ID=DP,Number=1,Type=Integer,Description="Depth">','##INFO=<ID=AF,Number=A,Type=Float,Description="Allele frequency">','##INFO=<ID=END,Number=1,Type=Integer,Description="End position">','##INFO=<ID=SVLEN,Number=.,Type=Integer,Description="SV length">','##INFO=<ID=SVTYPE,Number=1,Type=String,Description="SV type">','##INFO=<ID=MATEID,Number=.,Type=String,Description="Mate ID">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO',...sortBy(vr,v=>ci(v[0])*1e9+v[1]).map(v=>v[2])].join('\n')+'\n');
// reads
const qs='FFFFFFFFFF:::,,#',qual=n=>Array.from({length:n},()=>pick(qs)).join('');
const cigarLen=(ops)=>ops.reduce((a,[l,o])=>a+('MDN=X'.includes(o)?l:0),0);
function build(c,p0,ops,mm){
  let seq='',md='',run=0,nm=0,q=p0;const u=U[c];
  for(const [l,o] of ops){
    if(o==='M')for(let i=0;i<l;i++,q++){let b=u[q];if(b==='N')b=B[ri(0,3)];if(rnd()<mm){const x=other(b);seq+=x;md+=run+b;run=0;nm++}else{seq+=b;run++}}
    else if(o==='I'){for(let i=0;i<l;i++)seq+=B[ri(0,3)];nm+=l}
    else if(o==='S')for(let i=0;i<l;i++)seq+=B[ri(0,3)];
    else if(o==='D'){md+=run+'^'+u.substr(q,l);run=0;q+=l;nm+=l}
  }
  return{seq,md:md+run,nm,span:q-p0};
}
const shape=len=>{const r=rnd();if(r<0.06){const a=ri(30,len-30),d=ri(1,3);return[[a,'M'],[d,'I'],[len-a-d,'M']]}
  if(r<0.12){const a=ri(30,len-30),d=ri(1,4);return[[a,'M'],[d,'D'],[len-a,'M']]}
  if(r<0.16){const s=ri(3,20);return rnd()<0.5?[[s,'S'],[len-s,'M']]:[[len-s,'M'],[s,'S']]}
  return[[len,'M']]};
const hdr=`@HD\tVN:1.6\tSO:unsorted\n${names.map(n=>`@SQ\tSN:${n}\tLN:${L[n]}\n`).join('')}@RG\tID:rg1\tSM:synth\tPL:ILLUMINA\n`;
const rec=(nm,fl,c,p,mq,ops,rn,pn,tl)=>{const cg=ops.map(([l,o])=>l+o).join(''),r=build(c,p-1,ops,0.01);
  return{line:`${nm}\t${fl}\t${c}\t${p}\t${mq}\t${cg}\t${rn}\t${pn}\t${tl}\t${r.seq}\t${qual(r.seq.length)}\tNM:i:${r.nm}\tMD:Z:${r.md}\tRG:Z:rg1`,span:r.span}};
const reads=[];let pi=0;
for(const n of names){
  const np=Math.round(L[n]*P.cov/300);
  for(let i=0;i<np;i++,pi++){
    const frag=ri(250,400),p1=ri(1,L[n]-frag-10),o1=shape(150),o2=shape(150),mq=rnd()<0.9?60:ri(0,59),name=`r${pi}`;
    const p2=p1+frag-150,s1=cigarLen(o1),s2=cigarLen(o2),end=Math.max(p1+s1,p2+s2),tl=end-p1;
    let f1=99,f2=147;
    if(pi%97===3){f1|=0x400;f2|=0x400}
    if(pi%89===5)f2|=0x200;
    const a=rec(name,f1,n,p1,mq,o1,'=',p2,tl),b=rec(name,f2,n,p2,mq,o2,'=',p1,-tl);
    reads.push(a.line,b.line);
    if(pi%83===7)reads.push(rec(`${name}s`,256|f1&~0x400,n,p1,0,[[150,'M']],'=',p2,tl).line);
    if(pi%79===11){const c=ri(40,100);reads.push(rec(`${name}p`,2048|0,n,p1,mq,[[c,'S'],[150-c,'M']],'*',0,0).line)}
    if(pi%71===13)reads.push(`${name}u\t4\t${n}\t${p1}\t0\t*\t=\t${p1}\t0\t${build(n,p1-1,[[100,'M']],0).seq}\t${qual(100)}\tRG:Z:rg1`);
  }
}
reads.push(`unplaced1\t4\t*\t0\t0\t*\t*\t0\t0\t${'ACGT'.repeat(25)}\t${'I'.repeat(100)}\tRG:Z:rg1`);
w('reads.sam',hdr+reads.join('\n')+'\n');
const amp=[],na=Math.round(P.amp*2000/150);
for(let i=0;i<na;i++){const p=ri(10001,11851),rv=rnd()<0.5;amp.push(rec(`a${i}`,rv?16:0,'chr1',p,60,[[150,'M']],'*',0,0).line)}
w('amp.sam',hdr+amp.join('\n')+'\n');
if(mode==='test')for(const[f,g]of[['blocks.bed','crlf.bed'],['genes.gff3','crlf.gff3'],['genes.gtf','crlf.gtf'],['variants.vcf','crlf.vcf'],['signal.bedgraph','crlf.bedgraph']])w(g,readFileSync(join(out,f),'utf8').replace(/\n/g,'\r\n'));
