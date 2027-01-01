// Writes the text inputs of the genome browser fixtures. Deterministic: seeded PRNG, no timestamps.
// usage: node scripts/browser-fixtures.mjs <outdir> [--demo|--bench|--r2a|--svs|--arcs|--links|--split|--gt|--cohort|--reads <ref.fa>|--mods <ref.fa>]
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),rv=args.includes('--reads')?args.indexOf('--reads')+1:args.includes('--mods')?args.indexOf('--mods')+1:-1,out=args.find((a,i)=>!a.startsWith('--')&&i!==rv),mode=args.includes('--bench')?'bench':args.includes('--demo')?'demo':'test';
if(!out){console.error('usage: browser-fixtures.mjs <outdir> [--demo|--bench|--r2a|--svs|--arcs|--links|--split|--gt|--cohort|--reads <ref.fa>|--mods <ref.fa>]');process.exit(2)}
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
if(args.includes('--reads')){
  // reads track fixture: seed 20261207, reads.sam and expected/planted.json from the reference it is given
  st=20261207>>>0;
  const fa=args[rv];if(!fa||fa.startsWith('--')){console.error('usage: browser-fixtures.mjs <outdir> --reads <ref.fa>');process.exit(2)}
  const R={};let cur='';for(const l of readFileSync(fa,'utf8').split('\n')){if(l[0]==='>'){cur=l.slice(1).split(/\s/)[0];R[cur]=''}else if(cur)R[cur]+=l.trim().toUpperCase()}
  mkdirSync(join(out,'expected'),{recursive:true});
  const shuf=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=ri(0,i);[b[i],b[j]]=[b[j],b[i]]}return b},oth=b=>pick([...B].filter(x=>x!==b)),rdna=n=>Array.from({length:n},()=>B[ri(0,3)]).join('');
  const SNV=3001,INS=6001,DEL=[9001,9014],bare=new Set([SNV,INS-1,INS,...Array.from({length:DEL[1]-DEL[0]+3},(_,i)=>DEL[0]-1+i)]),cnt={},dep={},del={},wrong={};
  const all=[],mk=(n,f,c,p,mq,ops,o={})=>{const r={n,f,c,p,mq,ops,rc:'*',pn:0,tl:0,tags:[],err:false,sub:{},ins:'',q:'F'.charCodeAt(0)-33,noq:false,...o};all.push(r);return r};
  const cg=r=>r.ops.map(([l,o])=>l+o).join('');
  const body=r=>{ // SEQ and QUAL walk the CIGAR over the reference; base errors only where r.err and the column is not planted
    let q=r.p-1,seq='',ql=[];const u=R[r.c];
    for(const[l,o]of r.ops){
      if(o==='M')for(let i=0;i<l;i++,q++){
        const col=q+1;let b=r.sub[col]||u[q],qq=r.q;
        if(r.err&&!bare.has(col)&&rnd()<0.006){const w=oth(b),k=r.c+col+w;if((wrong[k]||0)<2){wrong[k]=(wrong[k]||0)+1;b=w;qq=ri(2,10)}}
        seq+=b;ql.push(qq);
        if(r.c==='chr1'){const d=cnt[col]??={};if(b!==u[q])d[b]=(d[b]||0)+1;dep[col]=(dep[col]||0)+1}
      }else if(o==='I'){seq+=r.ins.slice(0,l);for(let i=0;i<l;i++)ql.push(r.q)}
      else{if(o==='D'&&r.c==='chr1')for(let i=0;i<l;i++)del[q+1+i]=(del[q+1+i]||0)+1;q+=l}
    }
    return{seq,qual:r.noq?'*':ql.map(x=>String.fromCharCode(x+33)).join('')};
  };
  const mate=(a,b,tl,fa2,fb)=>{a.f=fa2;b.f=fb;a.rc=b.rc='=';a.pn=b.p;b.pn=a.p;a.tl=tl;b.tl=-tl};
  // 1,200 pairs on chr1:1-12000
  const pairs=[],cover=(r,p0,p1)=>r.p<=p0&&r.p+149>=p1;
  for(let i=0;i<1200;i++){
    const f=ri(280,420),p1=ri(1,12001-f),mq=i%50===17?0:60,rg=i%10<7?'sample1':'sample2',n=`p${String(i).padStart(4,'0')}`;
    const a=mk(n,0,'chr1',p1,mq,[[150,'M']],{err:true}),b=mk(n,0,'chr1',p1+f-150,mq,[[150,'M']],{err:true});
    if(i%2)mate(a,b,f,163,83);else mate(a,b,f,99,147);
    a.tags.push('RG:Z:'+rg);b.tags.push('RG:Z:'+rg);a.rg=b.rg=rg;pairs.push(a,b);
  }
  const mates=r=>pairs.filter(x=>x===r)[0]&&(pairs.indexOf(r)%2?2:1),lab=r=>`${r.n}/${mates(r)}`;
  const snvRef=R.chr1[SNV-1],snvAlt=snvRef==='T'?'C':'T',sOver=pairs.filter(r=>cover(r,SNV,SNV)),sCar=new Set(shuf(sOver).slice(0,Math.round(sOver.length*0.4)));
  for(const r of sOver){if(sCar.has(r)){r.sub[SNV]=snvAlt;r.tags.push('HP:i:1')}else r.tags.push('HP:i:2')}
  const iOver=pairs.filter(r=>cover(r,INS-1,INS)),iSh=shuf(iOver),n3=Math.round(iOver.length*0.3),n2=Math.round(iOver.length*0.1),i3=iSh.slice(0,n3),i2=iSh.slice(n3,n3+n2);
  for(const[set,len]of[[i3,3],[i2,2]])for(const r of set){const a=INS-r.p;r.ops=[[a,'M'],[len,'I'],[150-a,'M']];r.ins=rdna(len)}
  const dOver=pairs.filter(r=>cover(r,DEL[0]-1,DEL[1]+1)&&!r.ins),dCar=shuf(dOver).slice(0,Math.round(dOver.length*0.46)),dl=DEL[1]-DEL[0]+1;
  for(const r of dCar){const a=DEL[0]-r.p;r.ops=[[a,'M'],[dl,'D'],[150-a,'M']]}
  // 10 pairs of each class on chr1:12001-14000, every mate 150M
  const cls=[['lr350',350,99,147],['lrShort200',200,97,145],['lrLong1000',1000,97,145],['rl350',350,81,161],['ll350',350,65,129],['rr350',350,113,177]],cp={};
  for(const[k,ins,f1,f2]of cls){cp[k]=[];for(let i=0;i<10;i++){const p=ri(12001,14001-ins),n=`${k}_${i}`,a=mk(n,0,'chr1',p,60,[[150,'M']]),b=mk(n,0,'chr1',p+ins-150,60,[[150,'M']]);mate(a,b,ins,f1,f2);cp[k].push(n)}}
  cp.otherContig=[];
  for(let i=0;i<10;i++){const n=`oc_${i}`,a=mk(n,65,'chr1',ri(12001,13850),60,[[150,'M']],{rc:'chr2'}),b=mk(n,129,'chr2',ri(1000,10000),60,[[150,'M']],{rc:'chr1'});a.pn=b.p;b.pn=a.p;cp.otherContig.push(n)}
  // spliced single-end reads, 100 bp
  const spl=[[15901,17400,41,['XS:A:+']],[16001,16500,12,[]],[18001,18200,5,[]]],jn=[];
  spl.forEach(([s,e,c,tg],k)=>{for(let i=0;i<c;i++){
    const a=ri(10,90),t=k===1?[i<9?'XS:A:-':'TS:A:-']:tg;
    mk(`j${k}_${i}`,i%2?16:0,'chr1',s-a,60,[[a,'M'],[e-s+1,'N'],[100-a,'M']],{tags:t});
  }jn.push({start:s,end:e,strand:k===0?'+':k===1?'-':'?',count:c})});
  // 20 reads with ZF and ZB, 5 reads with QUAL *
  const zr=[],qr=[];
  for(let i=0;i<20;i++){const r=mk(`z${i}`,i%2?16:0,'chr1',1001+i*40,60,[[150,'M']],{tags:['ZF:f:0.5','ZB:B:c,1,2']});zr.push(r.n)}
  for(let i=0;i<5;i++){const r=mk(`q${i}`,i%2?16:0,'chr1',10501+i*100,60,[[150,'M']],{noq:true});qr.push(r.n)}
  const lines=all.map(r=>{const{seq,qual}=body(r);return[r.n,r.f,r.c,r.p,r.mq,cg(r),r.rc,r.pn,r.tl,seq,qual,...r.tags].join('\t')});
  // the shared rule (3 reads and 10 percent of the reads that span the column) must hold at the planted columns and nowhere else
  const shared=col=>{const d=(dep[col]||0)+(del[col]||0),m=Math.max(0,...Object.values(cnt[col]||{}),del[col]||0);return m>=3&&m/d>=0.1};
  for(let c=1;c<=R.chr1.length;c++)if(shared(c)!==(c===SNV||(c>=DEL[0]&&c<=DEL[1])))throw new Error(`reads fixture: shared rule at chr1:${c}`);
  const ph=[`@HD\tVN:1.6\tSO:unsorted`,...Object.keys(R).map(n=>`@SQ\tSN:${n}\tLN:${R[n].length}`),'@RG\tID:sample1\tSM:sample1\tPL:ILLUMINA','@RG\tID:sample2\tSM:sample2\tPL:ILLUMINA'];
  w('reads.sam',ph.join('\n')+'\n'+lines.join('\n')+'\n');
  const hp=n=>pairs.filter(r=>sOver.includes(r)&&r.tags.includes('HP:i:'+n)).length,ns=pairs.filter(r=>r.c==='chr1'&&r.p<=4200&&r.p+149>=4001).length;
  const ins=a=>a.map(r=>[lab(r),r.ins]).sort((x,y)=>x[0]<y[0]?-1:x[0]>y[0]?1:0).map(x=>x[1]);
  w('expected/planted.json',JSON.stringify({seed:20261207,reads:all.length,
    pairs:{count:1200,region:'chr1:1-12000',mapq0:pairs.filter(r=>r.mq===0).length/2,sample1:pairs.filter(r=>r.rg==='sample1').length/2,sample2:pairs.filter(r=>r.rg==='sample2').length/2},
    snv:{pos:SNV,ref:snvRef,alt:snvAlt,readsOver:sOver.length,carriers:sCar.size,hp1:hp(1),hp2:hp(2),carrierReads:[...sCar].map(lab).sort()},
    insertions:{before:INS,readsOver:iOver.length,len3:{count:i3.length,reads:i3.map(lab).sort(),seqs:ins(i3)},len2:{count:i2.length,reads:i2.map(lab).sort(),seqs:ins(i2)}},
    deletion:{start:DEL[0],end:DEL[1],length:dl,ref:R.chr1.slice(DEL[0]-1,DEL[1]),readsOver:dOver.length,carriers:dCar.length,carrierReads:dCar.map(lab).sort()},
    junctions:jn,
    pairClasses:Object.fromEntries(Object.entries(cp).map(([k,v])=>[k,{pairs:v.length,names:v}])),
    qualStar:{region:'chr1:10501-10950',reads:qr},
    zfzb:{region:'chr1:1001-1910',tags:['ZF:f:0.5','ZB:B:c,1,2'],reads:zr},
    noShared:{locus:'chr1:4001-4200',reads:ns}},null,2)+'\n');
  process.exit(0);
}
if(args.includes('--mods')){
  // base modification fixture: mods.sam and mods-other.sam, fixed text, no PRNG; the reference is only read
  const fa=args[rv];if(!fa||fa.startsWith('--')){console.error('usage: browser-fixtures.mjs <outdir> --mods <ref.fa>');process.exit(2)}
  const fai=readFileSync(fa+'.fai','utf8').trim().split('\n').map(l=>l.split('\t'));let u='',cur='';
  for(const l of readFileSync(fa,'utf8').split('\n')){if(l[0]==='>')cur=l.slice(1).split(/\s/)[0];else if(cur==='chr1')u+=l.trim().toUpperCase()}
  const R=(a,b)=>u.slice(a-1,b),hd=['@HD\tVN:1.6\tSO:unsorted',...fai.map(f=>`@SQ\tSN:${f[0]}\tLN:${f[1]}`)];
  const rd=(n,f,p,cg,sq,...tg)=>[n,f,'chr1',p,60,cg,'*',0,0,sq,sq==='*'?'*':'I'.repeat(sq.length),...tg].join('\t');
  const sam=a=>hd.join('\n')+'\n'+[...a].join('\n')+'\n';
  const m=[
    rd('m01',0,20011,'40M',R(20011,20050),'MM:Z:C+m?,2,0,2;','ML:B:C,230,40,128'),
    rd('m02',16,20016,'40M',R(20016,20055),'MM:Z:C+m?,5,0,0;','ML:B:C,250,20,180'),
    rd('m03',0,20021,'3S10M2I10M3D15M','AAA'+R(20021,20030)+'CC'+R(20031,20040)+R(20044,20058),'MM:Z:C+m.,1,2,0,3;','ML:B:C,200,90,140,60'),
    rd('m04',16,20031,'20M50N20M1S',R(20031,20050)+R(20101,20120)+'C','MM:Z:G-m?,0,6,1,1;','ML:B:C,210,100,150,30'),
    rd('m05',0,20021,'5H30M',R(20021,20050),'MN:i:30','MM:Z:C+mh?,1,3;','ML:B:C,60,170,220,30'),
    rd('m06',0,20061,'30M',R(20061,20090),'MM:Z:C+h?,1;C+m?,0,3;','ML:B:C,190,30,140'),
    rd('m07',0,20061,'40M',R(20061,20100),'MM:Z:C+m,1,2;C+76792?,0;A+a?,0,6;','ML:B:C,150,100,240,210,70'),
    rd('m08',0,20081,'30M',R(20081,20110),'MM:Z:N+n?,4;C+C?,2;','ML:B:C,11,22'),
    rd('m09',0,20091,'20M',R(20091,20110),'Mm:Z:C+m?,1;','Ml:B:C,245'),
    rd('m10',0,20091,'20M',R(20091,20110),'MM:Z:C+m?;C+h?,0;','ML:B:C,120'),
    rd('m11',0,20101,'10M','*','MM:Z:C+m?,0;','ML:B:C,200')];
  const o=(n,...tg)=>rd(n,0,20011,'20M',R(20011,20030),...tg);
  const x=[o('x1','MN:i:21','MM:Z:C+m?,0;','ML:B:C,200'),o('x2','MM:Z:C+m?,9;','ML:B:C,200'),o('x3','MM:Z:C+m?,x;','ML:B:C,200'),o('x4','MM:Z:C+m?,0;','ML:B:S,200'),o('x5','MM:Z:C+m?,0,0;','ML:B:C,200'),o('y1','MM:Z:C+m?,0;')];
  w('mods.sam',sam(m));w('mods-other.sam',sam(x));
  process.exit(0);
}
if(args.includes('--svs')){
  // structural variant fixture: svs.vcf, svs.bedpe and planted.json, fixed text, no PRNG. The feet follow the 3d spec rules and never read src/.
  const CL={chr1:40000,chr2:12000},nc=c=>c.replace(/^chr/,''),len=c=>CL['chr'+nc(c)];
  const hd=['##fileformat=VCFv4.3',...Object.entries(CL).map(([c,n])=>`##contig=<ID=${c},length=${n}>`),
    ...[['SVTYPE','1','String','Type of structural variant'],['END','1','Integer','End position'],['SVLEN','.','Integer','Length of the variant'],['CIPOS','2','Integer','Confidence interval around POS'],['CIEND','2','Integer','Confidence interval around END'],['MATEID','.','String','ID of the mate breakend'],['EVENT','1','String','ID of the event']].map(([i,n,t,d])=>`##INFO=<ID=${i},Number=${n},Type=${t},Description="${d}">`),
    '##INFO=<ID=IMPRECISE,Number=0,Type=Flag,Description="Imprecise structural variation">',
    ...[['DEL','Deletion'],['DUP','Duplication'],['INV','Inversion'],['INS','Insertion']].map(([i,d])=>`##ALT=<ID=${i},Description="${d}">`),'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  // [contig,pos,id,ref,alt,info]; sorted by contig then POS, ties in list order
  const V=[
    ['chr1',1000,'dl1','C','C[chr1:5001[','SVTYPE=BND;MATEID=dl2;EVENT=evdl'],['chr1',1000,'far1','G','G[chr1:38000[','SVTYPE=BND;MATEID=far2'],
    ['chr1',3000,'del1','T','<DEL>','SVTYPE=DEL;END=3500;SVLEN=-500'],['chr1',5001,'dl2','T',']chr1:1000]T','SVTYPE=BND;MATEID=dl1;EVENT=evdl'],
    ['chr1',6000,'del2imp','T','<DEL>','IMPRECISE;SVTYPE=DEL;END=6500;SVLEN=-500;CIPOS=-50,50;CIEND=-40,60'],['chr1',7000,'dup1','A','<DUP>','SVTYPE=DUP;SVLEN=400'],['chr1',8000,'inv1','G','<INV>','SVTYPE=INV;END=8400'],
    ['chr1',9000,'ins1','C','<INS>','SVTYPE=INS;SVLEN=300'],['chr1',9100,'ins2','A','ACGTACGTAC','SVTYPE=INS;SVLEN=9'],
    ['chr1',10000,'fA1','C','C[chr1:10600[','SVTYPE=BND;MATEID=fA2'],['chr1',10600,'fA2','T',']chr1:10000]T','SVTYPE=BND;MATEID=fA1'],
    ['chr1',11000,'fB1','G','G]chr1:11700]','SVTYPE=BND;MATEID=fB2'],['chr1',11700,'fB2','A','A]chr1:11000]','SVTYPE=BND;MATEID=fB1'],
    ['chr1',12000,'fC1','T',']chr1:12800]T','SVTYPE=BND;MATEID=fC2'],['chr1',12800,'fC2','C','C[chr1:12000[','SVTYPE=BND;MATEID=fC1'],
    ['chr1',13000,'fD1','A','[chr1:13900[A','SVTYPE=BND;MATEID=fD2'],['chr1',13900,'fD2','C','[chr1:13000[C','SVTYPE=BND;MATEID=fD1'],
    ['chr1',15000,'x1','A','A[chr2:3000[','SVTYPE=BND;MATEID=x2'],['chr1',16000,'nomate','C','C]chr1:30500]','SVTYPE=BND'],
    ['chr1',17000,'orphan','T','T[chr1:19500[','SVTYPE=BND;MATEID=ghost'],['chr1',18000,'two','G','G[chr1:26000[','SVTYPE=BND;MATEID=twoX,twoY'],
    ['chr1',19000,'impbnd','A','A]chr1:27000]','IMPRECISE;SVTYPE=BND;CIPOS=-20,20'],['chr1',20000,'delboth','T','<DEL>','SVTYPE=DEL;END=21000;SVLEN=-500'],
    ['chr1',21000,'sR1','A','A.','SVTYPE=BND'],['chr1',21500,'sL1','A','.A','SVTYPE=BND'],['chr1',22000,'sL2','A','.TGCA','SVTYPE=BND'],['chr1',22500,'sR2','T','TCC.','SVTYPE=BND'],
    ['chr1',23000,'delneg','T','<DEL>','SVTYPE=DEL;END=22900'],['chr1',24000,'alias','C','C[1:5000[','SVTYPE=BND'],['chr1',24500,'unplaced','G','G[chrUn:100[','SVTYPE=BND'],
    ['chr1',25000,'tel','T','T[chr1:0[','SVTYPE=BND'],['chr1',26500,'ctg','A','A[<ctg1>:1[','SVTYPE=BND'],
    ['chr1',27500,'twoalt','A','<DEL>,<DUP>','SVTYPE=DEL;END=28000;CIPOS=-10,10,-20,20'],['chr1',29000,'lenpos','G','<DEL>','SVTYPE=DEL;SVLEN=500'],['chr1',29500,'lenneg','G','<DEL>','SVTYPE=DEL;SVLEN=-500'],
    ['chr1',31000,'multi','A','A[chr1:32000[,A]chr2:100]','SVTYPE=BND'],['chr1',38000,'far2','T',']chr1:1000]T','SVTYPE=BND;MATEID=far1'],
    ['chr2',3000,'x2','G',']chr1:15000]G','SVTYPE=BND;MATEID=x1']];
  const BR=/^([^[\]]*)([[\]])([^[\]]+):(\d+)\2([^[\]]*)$/,vcf=V.map(([c,p,id,ref,alt,info])=>{
    const a=alt.split(',')[0],kv=Object.fromEntries(info.split(';').map(x=>x.split('=')).map(([k,v])=>[k,v??true])),o={id,contig:c,pos:p,arc:null,feet:null};
    const m=BR.exec(a),tag=kv.SVTYPE??/^<([^:>]+)/.exec(a)?.[1];
    if(m){
      const lead=m[1]!=='',right=m[2]==='[',mc=m[3],mp=+m[4],ml=len(mc),cl=x=>Math.max(0,ml===undefined?x:Math.min(ml,x));
      Object.assign(o,{arc:'bnd',feet:[lead?p:p-1,cl(right?mp-1:mp)],lead,right,mate:{contig:mc,pos:mp}});
    }else if(/^[ACGTN]*\.$/.test(a)||/^\.[ACGTN]*$/.test(a)){const single=a.endsWith('.')?'right':'left';Object.assign(o,{arc:'bnd',feet:[single==='right'?p:p-1],single})}
    else if(a[0]==='<'&&/^(DEL|DUP|INV)$/.test(tag)){
      const s=p-1;let e=s+ref.length;const sl=kv.SVLEN?Math.abs(+kv.SVLEN.split(',')[0]):0;
      if(kv.END!==undefined){if(+kv.END>s)e=+kv.END}else if(sl)e=s+1+sl;
      if(e-(s+1)>1)Object.assign(o,{arc:tag.toLowerCase(),feet:[s+1,e]});
    }
    return o;
  });
  if(vcf.some((r,i)=>i&&(r.contig===vcf[i-1].contig?r.pos<vcf[i-1].pos:r.contig<vcf[i-1].contig)))throw new Error('svs.vcf records are not sorted');
  const vcfText=hd.join('\n')+'\n'+V.map(r=>[r[0],r[1],r[2],r[3],r[4],60,'PASS',r[5]].join('\t')).join('\n')+'\n';
  // BEDPE: [label, columns]; data rows sorted -k1,1 -k2,2n in the C locale
  const R=[['dl','chr1 999 1000 chr1 5000 5001 . . + -'],['p1','chr1 2000 2100 chr1 30000 30100 p1 50 + -'],['p2','chr1 9000 9100 chr2 3000 3100 p2 80 + - ex1 12'],['zero','chr1 9300 9300 chr1 25000 25100 zero 10 - +'],
    ['dots','chr1 14000 14100 chr1 16000 16100 . . . .'],['half','chr1 17000 17100 . -1 -1 half 5 + .'],['bad5','chr1 18000 18100 chr1 19000'],['badrev','chr1 19500 19600 chr1 21500 21400 badrev . + -'],['p3','chr2 8000 8100 chr1 12000 12100 p3 30 - +']];
  const rows=R.map(([n,l])=>[n,l.split(' ')]).sort((a,b)=>(a[1][0]<b[1][0]?-1:a[1][0]>b[1][0]?1:0)||+a[1][1]-+b[1][1]);
  const head=['track name=svs','# svs fixture: structural variant pairs'],bedText=[...head,...rows.map(r=>r[1].join('\t'))].join('\n')+'\n';
  const foot=(a,st)=>st==='+'?a[2]:st==='-'?a[1]:(a[1]+a[2])/2;
  const bedpe=rows.map(([name,c],i)=>{
    const o={name,line:head.length+i+1,known:0,feet:null};
    if(c.length<6)return Object.assign(o,{bad:'fewer than 6 columns'});
    const an=[1,4].map(k=>c[k-1]==='.'||c[k]==='-1'?null:[c[k-1],+c[k],+c[k+1]]),st=[c[8],c[9]];
    for(const[k,a]of an.entries())if(a&&!(Number.isInteger(a[1])&&Number.isInteger(a[2])&&a[1]>=0&&a[1]<=a[2]))return Object.assign(o,{bad:`start${k+1} must be a whole number from 0 to end${k+1}`});
    o.known=an.filter(Boolean).length;if(o.known===2)o.feet=[foot(an[0],st[0]),foot(an[1],st[1])];
    return o;
  });
  const sha=x=>createHash('sha256').update(x).digest('hex');
  const windows=['chr1:900-5200','chr1:37500-38500','chr2:2500-3500','chr2:3001-3100','chr1:34001-35000','chr1:9001-9400'];
  w('svs.vcf',vcfText);w('svs.bedpe',bedText);
  w('planted.json',JSON.stringify({sha256:{'svs.vcf':sha(vcfText),'svs.bedpe':sha(bedText)},contigs:CL,windows,vcf,bedpe},null,1)+'\n');
  process.exit(0);
}
if(args.includes('--cohort')){
  // demo cohort: seed 20261225, 300 samples SYN0001 to SYN0300, about 120 records over chr1 (200,000 bp) and chr2 (60,000 bp), FORMAT GT
  st=20261225>>>0;const CL={chr1:200000,chr2:60000},NS=300,nm=Array.from({length:NS},(_,i)=>'SYN'+String(i+1).padStart(4,'0')),rows=[];
  const gtp=()=>{const r=rnd();return r<0.62?'0/0':r<0.78?'0/1':r<0.86?'1/1':r<0.9?'0|1':r<0.93?'1|0':r<0.97?'./.':'1/1'};
  for(const[c,n]of[['chr1',84],['chr2',36]]){const ps=new Set();while(ps.size<n)ps.add(ri(500,CL[c]-500));for(const p of[...ps].sort((a,b)=>a-b))rows.push([c,p,'.',pick('ACGT'),'.','.','.',`AC=${ri(1,60)}`,'GT',...nm.map(gtp)].join('\t'))}
  w('cohort.vcf',['##fileformat=VCFv4.3','##source=synthetic cohort of alignment-kit',...Object.entries(CL).map(([c,l])=>`##contig=<ID=${c},length=${l}>`),'##INFO=<ID=AC,Number=A,Type=Integer,Description="Alternate allele count">','##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">',['#CHROM','POS','ID','REF','ALT','QUAL','FILTER','INFO','FORMAT',...nm].join('\t'),...rows.map(r=>{const f=r.split('\t');f[4]=pick('ACGT'.replace(f[3],''));return f.join('\t')})].join('\n')+'\n');
  process.exit(0);
}
if(args.includes('--gt')||args.includes('--gtfin')){
  // sample call fixtures, seed 20261225. --gt writes the candidate rows (gt.cand.vcf) and what bcftools must print for each (gt.cand.exp); the shell moves the rows bcftools rejects or rewrites and runs --gtfin
  st=20261225>>>0;
  const hd=v=>[`##fileformat=VCFv${v}`,'##contig=<ID=chr1,length=40000>','##INFO=<ID=END,Number=1,Type=Integer,Description="End position">','##INFO=<ID=SVTYPE,Number=1,Type=String,Description="SV type">','##INFO=<ID=MATEID,Number=.,Type=String,Description="Mate ID">','##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">','##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allele depth">','##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Depth">','##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype quality">','##FORMAT=<ID=FT,Number=1,Type=String,Description="Sample filter">'];
  const SM=['ZZ_SENTINEL_A','ZZ_SENTINEL_B',...Array.from({length:10},(_,i)=>'S'+String(i+3).padStart(2,'0'))],cols=['#CHROM','POS','ID','REF','ALT','QUAL','FILTER','INFO','FORMAT'];
  // the 29 texts of the decode table of src/formats/gt.ts
  const TX=['0/0','0|0','0','0/0/0','0/1','1|0','0/2','0/0/1','0/1/2','1/1','2|2','1','1/1/1','1/2','1|2','1/2/2','./1','0/.','.|1','0/*','./.','.','.|.','','A/B','0/1|2','|0|1','/0|1','0/7'];
  const BG=['0/0','0/1','1/1','./.','0|1','1|0'],bg=(r,j)=>BG[(r*5+j*7+(r>>1))%6];
  const dp=(r,j)=>10+(r*3+j*5)%40,gq=(r,j)=>20+(r+j*11)%70;
  const rows=[];
  const row=(id,pos,ref,alt,info,fmt,gts,o={})=>{const cells=gts.map((g,j)=>fmt==='GT'?g:fmt==='GT:DP:GQ:FT'?`${g}:${dp(pos,j)}:${gq(pos,j)}:${(pos+j)%5===0?'LowGQ':'PASS'}`:fmt==='AD:GT'?`${(pos+j)%9+1},${(pos*3+j)%7},${j%3}:${g}`:`${dp(pos,j)}`);
    rows.push({id,pos,line:[ 'chr1',pos,id,ref,alt,'.','PASS',info,fmt,...cells].join('\t'),gts:fmt==='DP'?null:gts,crlf:!!o.crlf})};
  TX.forEach((t,k)=>{const g=SM.map((_,j)=>j===k%12?t:bg(k,j));row('g'+String(k).padStart(2,'0'),1000+k*1000,'A','C,G','.',k%2?'GT:DP:GQ:FT':'GT',g,{crlf:k===3||k===14})});
  row('gtnot1st',31000,'A','C,G','.','AD:GT',SM.map((_,j)=>j===4?'1/2':bg(31,j)));
  row('nogt',32000,'A','C','.','DP',SM.map(()=>''));
  rows.push({id:'short',pos:33000,line:['chr1',33000,'short','A','C','.','PASS','.','GT',...SM.slice(0,11).map((_,j)=>bg(33,j))].join('\t'),gts:null,crlf:false});
  row('star',34000,'G','A,*','.','GT',SM.map((_,j)=>['1/2','0/2','2/2','1|2','2','./2','0/1','1/1','./.','0/0','2|1','0|2'][j]));
  row('tri',35000,'A','C,G,T','.','GT',SM.map((_,j)=>['1/2','2/3','3/3','0/3','1/3','./3','1|3','2|2','0/1','1/1','3|2','0/0'][j]));
  row('del1',36000,'A','<DEL>','SVTYPE=DEL;END=36500','GT',SM.map((_,j)=>bg(36,j)));
  row('bnd1',37000,'A','A]chr1:39000]','SVTYPE=BND;MATEID=bnd2','GT',SM.map((_,j)=>bg(37,j)));
  row('bnd2',39000,'A','A]chr1:37000]','SVTYPE=BND;MATEID=bnd1','GT',SM.map((_,j)=>bg(39,j)));
  const nl=r=>r.line+(r.crlf?'\r\n':'\n');
  if(args.includes('--gt')&&!args.includes('--gtfin')){
    w('gt.cand.vcf',hd('4.3').concat(cols.concat(SM).join('\t')).join('\n')+'\n'+rows.map(nl).join(''));
    w('gt.cand.exp',rows.map(r=>r.gts?r.gts.map(g=>g).join(',')+',':'*').join('\n')+'\n');
    // the cohort: 1,000 samples by 200 records; the record `spanning` has 5 ALT alleles, 21 PL values a sample and a line past 65,280 bytes
    const NS=1000,nm=Array.from({length:NS},(_,i)=>'C'+String(i+1).padStart(4,'0')),crows=[],SP=100,gtc=(na)=>{const r=rnd();return r<0.7?'0/0':r<0.85?'0/'+ri(1,na):r<0.92?(()=>{const a=ri(1,na);return a+'/'+a})():r<0.95?'./.':r<0.98?'0|'+ri(1,na):ri(1,na)+'|'+ri(1,na)};
    const PLS=['0,30,300','0,24,223','30,0,250','300,30,0'],cq=[];
    for(let i=0;i<200;i++){const pos=100+190*i,na=i===SP?5:1,ad=i===SP||i%7===3,ref=pick('ACGT'),alts=Array.from({length:na},(_,k)=>'ACGT'.replace(ref,'')[k%3]).join(',');
      const cells=nm.map((_,j)=>{const g=gtc(na);if(!ad)return g;const k=(i+j)%4,pl=na===1?PLS[k%3].split(',').join(','):Array.from({length:(na+1)*(na+2)/2},(_,m)=>(m*17+k*31)%300+100).join(',');return `${g}:${(i+j)%30},${(i*j)%25}${na>1?','+Array(na-1).fill(7).join(','):''}:${20+(i+j)%40}:${50+(j%49)}:${pl}`});
      crows.push({id:'c'+String(i+1).padStart(3,'0'),pos,line:['chr1',pos,'c'+String(i+1).padStart(3,'0'),ref,alts,'.','PASS','.',ad?'GT:AD:DP:GQ:PL':'GT',...cells].join('\t')})}
    const ch=hd('4.3').filter(l=>!/ID=(END|SVTYPE|MATEID|FT)/.test(l)).concat('##FORMAT=<ID=PL,Number=G,Type=Integer,Description="Genotype likelihoods">');
    w('cohort.vcf',ch.concat(cols.concat(nm).join('\t')).join('\n')+'\n'+crows.map(r=>r.line).join('\n')+'\n');
    w('cohort.queried',JSON.stringify([crows[0],crows[1],crows[50],crows[SP],crows[150],crows[199]].map(r=>r.pos)));
    w('cohort.spanning',crows[SP].id);
  }else{
    const moved=new Map(readFileSync(join(out,'gt.moved'),'utf8').split('\n').filter(Boolean).map(l=>l.split('\t'))),keep=rows.filter(r=>!moved.has(r.id)),mv=rows.filter(r=>moved.has(r.id));
    const sha=x=>createHash('sha256').update(x).digest('hex'),H=v=>hd(v).concat(cols.concat(SM).join('\t'));
    const gtv=H('4.3').join('\n')+'\n'+keep.map(nl).join(''),oddv=hd('4.4').concat([...moved].map(([i,r])=>`##moved=${i} ${r}`),cols.concat(SM).join('\t')).join('\n')+'\n'+mv.map(nl).join('');
    const nonev=hd('4.3').concat(cols.slice(0,8).join('\t')).join('\n')+'\n'+['chr1\t5000\tn1\tA\tC\t.\tPASS\t.','chr1\t6000\tn2\tG\tT\t.\tPASS\t.','chr1\t7000\tn3\tC\tA,G\t.\tPASS\t.'].join('\n')+'\n';
    const dupv=hd('4.3').concat(cols.concat(['ZZ_SENTINEL_A','ZZ_SENTINEL_A']).join('\t')).join('\n')+'\n'+['chr1\t5000\td1\tA\tC\t.\tPASS\t.\tGT\t0/1\t1/1','chr1\t6000\td2\tG\tT\t.\tPASS\t.\tGT\t0|1\t./.','chr1\t7000\td3\tC\tA\t.\tPASS\t.\tGT\t1/1\t0/0'].join('\n')+'\n';
    w('gt.vcf',gtv);w('odd.vcf',oddv);w('none.vcf',nonev);w('dup.vcf',dupv);
    const odd=mv.flatMap(r=>(r.gts||[]).map(g=>({id:r.id,gt:g})));
    w('planted.json',JSON.stringify({sha256:{'gt.vcf':sha(gtv),'odd.vcf':sha(oddv),'none.vcf':sha(nonev),'dup.vcf':sha(dupv)},samples:SM,records:keep.map(r=>({id:r.id,pos:r.pos})),odd,moved:mv.map(r=>r.id),cohort:{samples:1000,records:200,spanning:readFileSync(join(out,'cohort.spanning'),'utf8'),queried:JSON.parse(readFileSync(join(out,'cohort.queried'),'utf8'))}},null,1)+'\n');
  }
  process.exit(0);
}
if(args.includes('--arcs')){
  // arcs bench fixture: seed 20261217, chr1 of 30,000 bp. 8 windows of 3 kb, 400 BND pairs, 125 DEL and 125 DUP in each, both ends inside the window; arcs.bedpe holds 650 rows a window; arcs-dense.vcf holds 2,400 BND pairs over the contig
  st=20261217>>>0;const WN=8,WW=3000,CLEN=30000,hd=['##fileformat=VCFv4.3',`##contig=<ID=chr1,length=${CLEN}>`,'##INFO=<ID=SVTYPE,Number=1,Type=String,Description="Type of structural variant">','##INFO=<ID=END,Number=1,Type=Integer,Description="End position">','##INFO=<ID=SVLEN,Number=.,Type=Integer,Description="Length of the variant">','##INFO=<ID=MATEID,Number=.,Type=String,Description="ID of the mate breakend">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  const bnd=(id,a,b,q)=>[[a,`${id}_1`,'A',`A[chr1:${b}[`,`SVTYPE=BND;MATEID=${id}_2`],[b,`${id}_2`,'C',`]chr1:${a}]C`,`SVTYPE=BND;MATEID=${id}_1`]].map(([p,i,r,al,inf])=>({p,s:['chr1',p,i,r,al,q,'PASS',inf].join('\t')})),vsort=a=>a.sort((x,y)=>x.p-y.p).map(x=>x.s);
  const pair=(lo,hi)=>{const a=ri(lo,hi-60),b=ri(a+50,Math.min(hi,a+2500));return[a,b]};
  const recs=[],bp=[],per=[];
  for(let k=0;k<WN;k++){const lo=k*WW+1,hi=(k+1)*WW;let keys=0;
    for(let i=0;i<400;i++){const[a,b]=pair(lo,hi);recs.push(...bnd(`b${k}_${i}`,a,b,ri(20,99)));bp.push(['chr1',a-1,a,'chr1',b-1,b,`b${k}_${i}`,ri(20,99),'+','-']);keys++}
    for(const ty of['DEL','DUP'])for(let i=0;i<125;i++){const[a,b]=pair(lo,hi);recs.push({p:a,s:['chr1',a,`${ty.toLowerCase()}${k}_${i}`,'T',`<${ty}>`,ri(20,99),'PASS',`SVTYPE=${ty};END=${b};SVLEN=${ty==='DEL'?a-b:b-a}`].join('\t')});bp.push(['chr1',a-1,a,'chr1',b-1,b,`${ty.toLowerCase()}${k}_${i}`,ri(20,99),'+','-']);keys++}
    per.push({window:`chr1:${lo}-${hi}`,keys,records:400*2+250})}
  const dense=[];for(let i=0;i<2400;i++){const a=ri(1,CLEN-60),b=ri(a+50,CLEN);dense.push(...bnd(`d${i}`,a,b,ri(20,99)))}
  w('arcs.vcf',hd.concat(vsort(recs)).join('\n')+'\n');w('arcs-dense.vcf',hd.concat(vsort(dense)).join('\n')+'\n');
  w('arcs.bedpe',bp.map(r=>r.join('\t')).join('\n')+'\n');
  w('arcs.json',JSON.stringify({seed:20261217,contig:'chr1',length:CLEN,windows:per,records:recs.length,rows:bp.length,denseRecords:dense.length,denseKeys:2400})+'\n');
  process.exit(0);
}
if(args.includes('--links')){
  // links bench fixture: seed 20261226, chrA and chrB of 30,000 bp. cross.vcf: 5,000 BND keys, 8 windows of 3 kb alternating chrA and chrB; cross10.vcf: the arcs.vcf layout on chrA shifted 3 kb right with 40 far ends a window and no end on the last base of a window, since that end also sits on the start edge of the next view; split.vcf: 5,000 keys across the 2 contigs; links.bam and sa.bam: pairs and split reads
  st=20261226>>>0;const CL=30000,WW=3000,hd=['##fileformat=VCFv4.3',`##contig=<ID=chrA,length=${CL}>`,`##contig=<ID=chrB,length=${CL}>`,'##INFO=<ID=SVTYPE,Number=1,Type=String,Description="Type of structural variant">','##INFO=<ID=END,Number=1,Type=Integer,Description="End position">','##INFO=<ID=SVLEN,Number=.,Type=Integer,Description="Length of the variant">','##INFO=<ID=MATEID,Number=.,Type=String,Description="ID of the mate breakend">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  const rec=(c,p,id,r,al,q,inf)=>({c,p,s:[c,p,id,r,al,q,'PASS',inf].join('\t')}),bnd=(id,c1,a,c2,b,q)=>[rec(c1,a,`${id}_1`,'A',`A[${c2}:${b}[`,q,`SVTYPE=BND;MATEID=${id}_2`),rec(c2,b,`${id}_2`,'C',`]${c1}:${a}]C`,q,`SVTYPE=BND;MATEID=${id}_1`)],vsort=a=>a.sort((x,y)=>(x.c<y.c?-1:x.c>y.c?1:0)||x.p-y.p).map(x=>x.s);
  const win=k=>{const lo=10001+WW*(k>>1);return{c:k%2?'chrB':'chrA',lo,hi:lo+WW-1}};
  const cr=[];for(let i=0;i<5000;i++){const a=win(2*(i%4)),b=win(2*((i+(i>>2))%4)+1);cr.push(...bnd(`x${i}`,a.c,ri(a.lo,a.hi),b.c,ri(b.lo,b.hi),ri(20,99)))}
  w('cross.vcf',hd.concat(vsort(cr)).join('\n')+'\n');
  const w10=k=>({lo:3001+WW*k,hi:6000+WW*k}),c10=[];let planted=0;
  for(let k=0;k<8;k++){const {lo,hi}=w10(k);
    for(let i=0;i<400;i++){let a=ri(lo,hi-60),b=Math.min(hi-1,ri(a+50,Math.min(hi,a+2500))),q=ri(20,99);
      if(i%10===0){const f=w10((k+1+(i/10|0)%7)%8);b=ri(f.lo,f.hi);planted++}
      c10.push(...bnd(`b${k}_${i}`,'chrA',a,'chrA',b,q))}
    for(const ty of['DEL','DUP'])for(let i=0;i<125;i++){const a=ri(lo,hi-60),b=Math.min(hi-1,ri(a+50,Math.min(hi,a+2500)));c10.push(rec('chrA',a,`${ty.toLowerCase()}${k}_${i}`,'T',`<${ty}>`,ri(20,99),`SVTYPE=${ty};END=${b};SVLEN=${ty==='DEL'?a-b:b-a}`))}}
  w('cross10.vcf',hd.concat(vsort(c10)).join('\n')+'\n');
  const sp=[];for(let i=0;i<5000;i++)sp.push(...bnd(`s${i}`,'chrA',ri(1,CL),'chrB',ri(1,CL),ri(20,99)));
  w('split.vcf',hd.concat(vsort(sp)).join('\n')+'\n');
  w('links.chrom.sizes',`chrA\t${CL}\nchrB\t${CL}\n`);
  const seq=Array.from({length:100},()=>B[ri(0,3)]).join(''),ql='I'.repeat(100),t=(...f)=>f.join('\t'),sq=['chrA','chrB'],same=[],crossR=[];let crossPairs=0;
  const rd=(n,f,c,p,cg,s,mc,mp,tl,...tg)=>t(n,f,c,p,60,cg,mc,mp,tl,s,'I'.repeat(s.length),...tg);
  for(let i=0;i<11200;i++){const c=sq[i&1],o=sq[1-(i&1)],p=10001+Math.floor((i>>1)*9650/5600);
    if(i%9===0){crossPairs++;crossR.push(rd(`p${i}`,97,c,p,'100M',seq,o,p,0),rd(`p${i}`,145,o,p,'100M',seq,c,p,0))}
    else same.push(rd(`p${i}`,99,c,p,'100M',seq,'=',p+250,350),rd(`p${i}`,147,c,p+250,'100M',seq,'=',p,-350))}
  const sa=[];for(let j=0;j<600;j++){const p=10001+16*j,rv=j%3===0,h=j%2?'H':'S',g=`50${h}50M`,s2=rv?'-':'+',a=seq.slice(0,50),b=seq.slice(50);
    sa.push(rd(`s${j}`,rv?16:0,'chrA',p,'50M50S',seq,'*',0,0,`SA:Z:chrB,${p},${s2},${g},60,0;`),rd(`s${j}`,rv?2064:2048,'chrB',p,g,h==='H'?b:seq,'*',0,0,`SA:Z:chrA,${p},${s2},50M50S,60,0;`))}
  const sh=['@HD\tVN:1.6\tSO:unsorted',...sq.map(c=>`@SQ\tSN:${c}\tLN:${CL}`)].join('\n')+'\n';
  w('links.sam',sh+same.concat(crossR).join('\n')+'\n');w('sa.sam',sh+same.concat(sa).join('\n')+'\n');
  const wl=f=>Array.from({length:8},(_,k)=>{const x=f(k);return`${x.c}:${x.lo}-${x.hi}`});
  w('links.meta',JSON.stringify({seed:20261226,crossKeys:5000,cross10Planted:planted,crossPairs,saReads:600,splitRecords:10000,windows:wl(win),windows10:wl(k=>({c:'chrA',...w10(k)}))})+'\n');
  process.exit(0);
}
if(args.includes('--split')){
  // split view fixture: 2 contigs from seed 20261226; every record below is fixed text. Outputs the 6 text inputs and planted.json.
  st=20261226>>>0;
  const CL={chrA:20000,chrB:20000},U={};
  for(const c of Object.keys(CL))U[c]=Array.from({length:CL[c]},()=>B[ri(0,3)]).join('');
  w('ref.fa',Object.keys(CL).map(c=>`>${c}\n`+U[c].match(/.{1,60}/g).join('\n')+'\n').join(''));
  const R=(c,a,b)=>U[c].slice(a-1,b),rc=s=>[...s].reverse().map(x=>({A:'T',C:'G',G:'C',T:'A'})[x]).join(''),t=(...f)=>f.join('\t');
  // reads: [name, flag, contig, pos, cigar, seq, mate contig, mate pos, tlen, tags]
  const rd=(n,f,c,p,cg,sq,mc,mp,tl,...tg)=>t(n,f,c,p,60,cg,mc,mp,tl,sq,'I'.repeat(sq.length),...tg);
  const rows=[],cross=['ZZ_READ_A','x2','x3','x4','x5','x6'],split=['ZZ_READ_B','s2','s3','s4','s5','s6'],far=['f1','f2','f3','f4'],shared=['f1','sh1'];
  const CF=[[97,145],[97,145],[97,145],[65,129],[81,161],[113,177]],CA=[4900,4920,4940,5100,5120,5140],CB=[12000,12030,12060,12100,12130,12160];
  cross.forEach((n,k)=>{const mc=k<3?['MC:Z:50M']:[];
    rows.push(rd(n,CF[k][0],'chrA',CA[k],'50M',R('chrA',CA[k],CA[k]+49),'chrB',CB[k],0,...mc),rd(n,CF[k][1],'chrB',CB[k],'50M',R('chrB',CB[k],CB[k]+49),'chrA',CA[k],0,...mc))});
  const SA=[4951,4961,4971,4981,5200,5210],SB=[12000,12010,12020,12030,12200,12210],SS=['+','+','+','+','-','-'],SC=['S','H','S','H','S','H'];
  split.forEach((n,k)=>{const a=R('chrA',SA[k],SA[k]+49),b=R('chrB',SB[k],SB[k]+49),fw=SS[k]==='+',cg=fw?`50${SC[k]}50M`:`50M50${SC[k]}`,clip=fw?a:rc(a);
    const seq=SC[k]==='H'?b:fw?clip+b:b+clip;
    rows.push(rd(n,0,'chrA',SA[k],'50M50S',a+b,'*',0,0,`SA:Z:chrB,${SB[k]},${SS[k]},${cg},60,0;`),rd(n,fw?2048:2064,'chrB',SB[k],cg,seq,'*',0,0,`SA:Z:chrA,${SA[k]},+,50M50S,60,0;`))});
  const FP=[['chrA',2000,14000],['chrA',2100,14100],['chrB',3000,16000],['chrB',3100,16100],['chrA',2000,14000]];
  [...far,'sh1'].forEach((n,k)=>{const [c,a,b]=FP[k],tl=b-a+50;rows.push(rd(n,97,c,a,'50M',R(c,a,a+49),'=',b,tl),rd(n,145,c,b,'50M',R(c,b,b+49),'=',a,-tl))});
  const hdr=o=>['@HD\tVN:1.6\tSO:unsorted',...o.map(c=>`@SQ\tSN:${c}\tLN:${CL[c]}`)].join('\n')+'\n',sam=o=>hdr(o)+rows.join('\n')+'\n';
  w('reads.sam',sam(['chrA','chrB']));w('rev.sam',sam(['chrB','chrA']));
  const inf=[['SVTYPE','1','String','Type of structural variant'],['END','1','Integer','End position'],['SVLEN','.','Integer','Length of the variant'],['CIPOS','2','Integer','Confidence interval around POS'],['CIEND','2','Integer','Confidence interval around END'],['MATEID','.','String','ID of the mate breakend'],['EVENT','1','String','ID of the event']].map(([i,n,ty,d])=>`##INFO=<ID=${i},Number=${n},Type=${ty},Description="${d}">`);
  const hd=['##fileformat=VCFv4.3',...Object.entries(CL).map(([c,n])=>`##contig=<ID=${c},length=${n}>`),...inf,'##INFO=<ID=IMPRECISE,Number=0,Type=Flag,Description="Imprecise structural variation">',...['DEL','DUP','INV'].map(i=>`##ALT=<ID=${i},Description="${i}">`),'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  const vt=V=>hd.join('\n')+'\n'+V.map(([c,p,id,al,i])=>[c,p,id,R(c,p,p),al.replace('@',R(c,p,p)),60,'PASS',i].join('\t')).join('\n')+'\n';
  // breakend pairs: A on chrA, B on chrB; forms t[p[ + ]p]t, t]p] + t]p], [p[t + [p[t, ]p]t + t[p[
  const PA=[5000,6000,7000,8000],PB=[12000,13000,14000,15000],CI=['-10,10','-20,20','-30,30','-15,15'],CE=['-5,5','-8,8','-12,12','-6,6'];
  const rb=(c,p)=>R(c,p,p),AA=k=>{const r=rb('chrA',PA[k]),m=`chrB:${PB[k]}`;return[`${r}[${m}[`,`${r}]${m}]`,`[${m}[${r}`,`]${m}]${r}`][k]},AB=k=>{const r=rb('chrB',PB[k]),m=`chrA:${PA[k]}`;return[`]${m}]${r}`,`${r}]${m}]`,`[${m}[${r}`,`${r}[${m}[`][k]};
  const bi=(k,m)=>`${k===1?'IMPRECISE;':''}SVTYPE=BND;MATEID=${m};EVENT=ev${k+1};CIPOS=${CI[k]};CIEND=${CE[k]}`;
  const BA=[0,1,2,3].map(k=>['chrA',PA[k],`bndA${k+1}`,AA(k),bi(k,`bndB${k+1}`)]),BB=[0,1,2,3].map(k=>['chrB',PB[k],`bndB${k+1}`,AB(k),bi(k,`bndA${k+1}`)]);
  const BN=[...BA,...BB];
  const SV=[['chrA',3000,'del1','<DEL>','SVTYPE=DEL;END=3500;SVLEN=-500;CIEND=-40,60'],['chrA',7000,'dup1','<DUP>','SVTYPE=DUP;SVLEN=400'],['chrA',8000,'inv1','<INV>','SVTYPE=INV;END=8400'],['chrA',12000,'sdel1','<DEL>','SVTYPE=DEL;END=12600'],
    ['chrA',15000,'bnd1','@[chrB:3000[','SVTYPE=BND'],['chrA',16000,'.','@[chrB:5000[','SVTYPE=BND'],['chrA',17000,'ctg1','@[<ctg1>:1[','SVTYPE=BND'],['chrA',18000,'telo1','@[chrB:0[','SVTYPE=BND'],['chrA',19000,'sgl1','@.','SVTYPE=BND']];
  w('bnd.vcf',vt(BN));w('svs.vcf',vt(SV));
  const BE=[['pe5','chrA',2000,2050,'chrA',14000,14050,'+','-'],['pe1','chrA',4990,5010,'chrB',11990,12010,'+','-'],['pe2','chrA',5990,6010,'chrB',12990,13010,'+','+'],['pe3','chrA',6990,7010,'chrB',13990,14010,'-','-'],['pe4','chrA',7990,8010,'chrB',14990,15010,'-','+'],['pe6','chrB',3000,3050,'chrB',16000,16050,'.','.']];
  w('pairs.bedpe',BE.map(([id,c1,s1,e1,c2,s2,e2,a,b])=>t(c1,s1,e1,c2,s2,e2,id,'.',a,b)).join('\n')+'\n');
  // mate windows: answer 5 rule over the VCF text (centre on the mate position, half width from this record's CIPOS)
  const num=n=>n.toLocaleString('en-US'),mates={};
  for(const [c,p,id,al,i] of [...BN,...SV]){
    const m=/[[\]]([^:[\]]+):(\d+)[[\]]/.exec(al);if(!m||m[1][0]==='<')continue;
    const kv=Object.fromEntries(i.split(';').map(x=>x.split('='))),[a,b]=(kv.CIPOS??'0,0').split(',').map(Number),half=Math.max(500,Math.max(Math.abs(a),Math.abs(b))+100),at=Math.max(1,+m[2]);
    if(id==='telo1')continue;
    mates[id==='.'?c+':'+num(p):id]=m[1]+':'+num(Math.max(1,at-half+1))+'-'+num(at+half);
  }
  const form=a=>/^[^[\]]/.test(a)?(a.includes('[')?'t[p[':'t]p]'):a[0]==='['?'[p[t':']p]t';
  const kvOf=i=>Object.fromEntries(i.split(';').map(x=>x.split('=')));
  const W=[['bnd.vcf.gz','chrA:4900-5100',['bndA1']],['bnd.vcf.gz','chrB:11900-12100',['bndB1']],['svs.vcf.gz','chrA:2900-3600',['del1']],['svs.vcf.gz','chrA:6900-7100',['dup1']],['svs.vcf.gz','chrA:7900-8500',['inv1']],['svs.vcf.gz','chrA:11900-12700',['sdel1']],['svs.vcf.gz','chrA:14900-15100',['bnd1']],['svs.vcf.gz','chrA:15900-16100',['.']],['svs.vcf.gz','chrA:16900-17100',['ctg1']],['svs.vcf.gz','chrA:17900-18100',['telo1']],['svs.vcf.gz','chrA:18900-19100',['sgl1']],['pairs.bedpe.gz','chrA:4900-5100',['pe1']],['pairs.bedpe.gz','chrB:2900-3100',['pe6']]];
  const sh=f=>createHash('sha256').update(readFileSync(join(out,f))).digest('hex');
  w('planted.json',JSON.stringify({seed:20261226,contigs:CL,sentinels:['ZZ_READ_A','ZZ_READ_B'],reads:{cross,split,far,shared},
    bnd:BN.map(([c,p,id,al,i])=>({id,mate:kvOf(i).MATEID,form:form(al),imprecise:'IMPRECISE' in kvOf(i)})),
    svs:{del:'del1',dup:'dup1',inv:'inv1',oneLine:'bnd1',ctg:'ctg1',telo:'telo1',single:'sgl1',short:'sdel1',dot:'.'},
    bedpe:BE.map(r=>r[0]),windows:W.map(([file,locus,ids])=>({file,locus,ids})),mates,
    sha256:Object.fromEntries(['bnd.vcf','pairs.bedpe','reads.sam','ref.fa','rev.sam','svs.vcf'].map(f=>[f,sh(f)]))},null,1)+'\n');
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
// demo: synthetic cytobands (UCSC cytoBand columns), a fixed pattern with no random draws, so the other files keep their bytes
if(mode==='demo'){const S=['gneg','gpos25','gneg','gpos50','gneg','gpos75','gpos100','gvar'],rows=[];for(const n of names){const e=L[n],a=Math.round(e*0.45/1000)*1000,k=Math.round(e/10/1000)*1000;let x=0,i=0,pq='p';while(x<e){let y=Math.min(x+k,e),st=S[i%S.length],nm;if(x<a&&y>a)y=a;if(x===a){pq='q';rows.push([n,x,x+k/2,'p11.1','acen'],[n,x+k/2,x+k,'q11.1','acen']);x+=k;i++;continue}nm=pq+(1+Math.floor(i/2))+'.'+(1+i%2);rows.push([n,x,y,nm,st]);x=y;i++}}w('cytobands.txt',rows.map(r=>r.join('\t')).join('\n')+'\n')}
