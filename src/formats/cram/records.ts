import type {ReadBatch} from '../bam';
import {BAM_RECORD,CIGAR_OPS,QUERY_BYTES,QUERY_RECORDS} from '../limits';
import {tagEnd} from '../tags';
import {bounded,series,valid} from './series';

interface Slice {id:number;start:number;span:number;count:number;counter:number;atEnd?:boolean}
const enc=new TextEncoder();
class Bytes {
  data=new Uint8Array(1024);
  n=0;
  reserve(n:number){
    const end=bounded(this.n+n,QUERY_BYTES);
    if(end>this.data.length){
      const a=new Uint8Array(Math.min(QUERY_BYTES,Math.max(end,this.data.length*2)));a.set(this.data);this.data=a;
    }
    this.n=end;
  }
  add(x:Uint8Array){const at=this.n;this.reserve(x.length);this.data.set(x,at);}
  push(...xs:number[]){const at=this.n;this.reserve(xs.length);this.data.set(xs,at);}
  text(s:string){bounded(s.length,BAM_RECORD);this.add(enc.encode(s));this.push(0);}
  ascii(s:string){const at=this.n;this.reserve(s.length);for(let i=0;i<s.length;i++)this.data[at+i]=s.charCodeAt(i);}
  result(){return this.data.slice(0,this.n);}
}

/** CRAM 3 section 10. Read coordinates advance independently of reference positions. */
function mapped(s:ReturnType<typeof series>,ref:string,offset:number,seq:Uint8Array,qual:Uint8Array,ops:number[],edits:boolean,atEnd:boolean,md?:Bytes){
  const {byte,get,bytes}=s;
  const first=ops.length,n=seq.length;
  let pos=0,r=offset,fp=0,matches=0,nm=0;
  const tagStart=md?.n??0;
  function mismatch(deleted:number){
    if(md){
      const run=String(matches);
      bounded(md.n-tagStart+run.length+1+deleted,BAM_RECORD);
      md.ascii(run);
      if(deleted){md.push(94);md.ascii(ref.slice(r,r+deleted).padEnd(deleted,'N'));}
      else md.push(ref.charCodeAt(r));
    }
    matches=0;nm+=deleted||1;
  }
  function op(code:number,len:number){
    valid(len>0&&len<0x10000000);
    if(ops.length>first&&(ops[ops.length-1]&15)===code){
      const combined=(ops[ops.length-1]>>>4)+len;valid(combined<0x10000000);
      ops[ops.length-1]=combined*16+code;
    }else{
      bounded(ops.length+1-first,CIGAR_OPS);bounded(ops.length+1,QUERY_BYTES/32);ops.push(len*16+code);
    }
  }
  function base(b:number){
    valid(pos<n&&(atEnd||r<ref.length));
    seq[pos++]=b;
    if(edits&&r<ref.length){
      if(b===ref.charCodeAt(r)&&b!==78)matches++;
      else mismatch(0);
    }
    r++;
  }
  function align(end:number){
    valid(end>=pos&&end<=n&&(atEnd||r+end-pos<=ref.length));
    if(end>pos){op(0,end-pos);while(pos<end)base(ref.charCodeAt(r)||78);}
  }
  const count=bounded(get('FN'),CIGAR_OPS);
  for(let j=0;j<count;j++){
    const fc=String.fromCharCode(byte('FC')),delta=get('FP');
    valid(delta>=0);fp+=delta;const at=fp-1;valid(at>=0&&at<=n);
    if(fc==='q'||fc==='Q'){
      const scores=fc==='Q'?Uint8Array.of(byte('QS')):bytes('QQ');
      valid(at+scores.length<=n);qual.set(scores,at);continue;
    }
    align(at);
    if(fc==='X'||fc==='B'||fc==='b'){
      if(fc==='b'){
        const b=bytes('BB');op(0,b.length);for(const x of b)base(x);
      }else{
        op(0,1);
        if(fc==='B'){base(byte('BA'));qual[at]=byte('QS');}
        else{const x=s.matrix.get(ref[r]??'N')?.[byte('BS')];valid(x!==undefined);base(x);}
      }
    }else if(fc==='I'||fc==='S'||fc==='i'){
      const b=fc==='i'?Uint8Array.of(byte('BA')):bytes(fc==='S'?'SC':'IN');
      valid(pos+b.length<=n);seq.set(b,pos);pos+=b.length;
      op(fc==='S'?4:1,b.length);if(fc!=='S')nm+=b.length;
    }else if(fc==='D'||fc==='N'){
      const len=get(fc==='D'?'DL':'RS');op(fc==='D'?2:3,len);valid(atEnd||r+len<=ref.length);
      if(fc==='D'&&edits)mismatch(len);
      r+=len;
    }else if(fc==='H'||fc==='P')op(fc==='H'?5:6,get(fc==='H'?'HC':'PD'));
    else throw new Error('format');
  }
  align(n);
  md?.text(String(matches));
  return {span:r-offset,nm};
}

/** Decode a complete, already reference-verified single-reference slice before applying a window. */
export function decodeRecords(header:Uint8Array,core:Uint8Array,external:Map<number,Uint8Array>,slice:Slice,reference:string,groups:string[]):ReadBatch{
  const n=bounded(slice.count,QUERY_RECORDS),s=series(header,core,external),{get,byte,bytes}=s;
  valid(reference.length===slice.span&&slice.id>=0&&slice.start>0);
  const start=new Int32Array(n),end=new Int32Array(n),flag=new Uint16Array(n),mapq=new Uint8Array(n),
    mateRef=new Int32Array(n).fill(-1),matePos=new Int32Array(n).fill(-1),tlen=new Int32Array(n),
    next=new Int32Array(n).fill(-1),head=new Int32Array(n).fill(-1),
    nameOff=new Uint32Array(n+1),cigarOff=new Uint32Array(n+1),seqOff=new Uint32Array(n+1),tagOff=new Uint32Array(n+1),
    names=new Bytes(),seq=new Bytes(),qual=new Bytes(),tags=new Bytes(),ops:number[]=[];
  let last=slice.start,basesDecoded=0;
  for(let i=0;i<n;i++){
    const bf=get('BF'),cf=get('CF'),len=bounded(get('RL'),BAM_RECORD),ap=get('AP')+(s.delta?last:0),group=get('RG');
    valid(bf>=0&&bf<=65535&&cf>=0&&cf<=15&&(cf&6)!==6&&ap>=last&&ap<slice.start+slice.span&&ap<=2147483647);
    valid(group>=-1&&group<groups.length);
    start[i]=ap-1;last=ap;flag[i]=bf;
    let name=s.names?bytes('RN'):undefined;
    if(cf&2){
      const mf=get('MF');valid(mf>=0&&mf<=3);
      flag[i]|=(mf&1?32:0)|(mf&2?8:0);
      if(!s.names)name=bytes('RN');
      mateRef[i]=get('NS');const np=get('NP');valid(np>=0&&mateRef[i]>=-1);matePos[i]=np-1;tlen[i]=get('TS');
    }else if(cf&4){
      const j=i+1+get('NF');valid(j>i&&j<n&&head[j]===-1);
      next[i]=j;head[j]=head[i]===-1?i:head[i];
    }
    name??=enc.encode('read'+(slice.counter+(head[i]===-1?i:head[i])+1));
    bounded(name.length,BAM_RECORD);names.add(name);
    const line=s.tags[get('TL')];valid(line);
    let md=false,nm=false,rg=false;
    for(const code of line){
      const p=tags.n,b=bytes(code);
      bounded(p-tagOff[i]+3+b.length,BAM_RECORD);
      tags.push(code>>16,code>>8,code);tags.add(b);
      valid(tagEnd(tags.data,p,tags.n)===tags.n);
      const id=code>>8;
      if(id===0x4d44)md=true;
      if(id===0x4e4d)nm=true;
      if(id===0x5247)rg=true;
    }
    const missing=!!(cf&8);
    bounded(basesDecoded+=len,QUERY_BYTES/2);
    const bases=new Uint8Array(len),scores=new Uint8Array(len).fill(255);
    if(bf&4){
      for(let j=0;j<len;j++)bases[j]=byte('BA');
      end[i]=ap;
    }else{
      const derive=!missing&&!md;
      if(derive)tags.push(77,68,90);
      const edit=mapped(s,reference,ap-slice.start,bases,scores,ops,!missing&&(!md||!nm),!!slice.atEnd,derive?tags:undefined);
      const mq=get('MQ');valid(mq>=0&&mq<=255);mapq[i]=mq;
      end[i]=start[i]+Math.max(1,edit.span);valid(end[i]>start[i]);
      if(!missing&&!nm){
        const x=edit.nm;
        if(x<=255)tags.push(78,77,67,x);
        else if(x<=65535)tags.push(78,77,83,x,x>>8);
        else tags.push(78,77,105,x,x>>8,x>>16,x>>24);
      }
    }
    if(!rg&&group>=0){tags.push(82,71,90);tags.text(groups[group]);}
    bounded(tags.n-tagOff[i],BAM_RECORD);
    if(cf&1)for(let j=0;j<len;j++)scores[j]=byte('QS');
    if(!missing){seq.add(bases);qual.add(scores);}
    seqOff[i+1]=seq.n;nameOff[i+1]=names.n;tagOff[i+1]=tags.n;cigarOff[i+1]=ops.length;
    bounded(seq.n*2+names.n+tags.n+ops.length*4+43*n,QUERY_BYTES);
  }
  s.finish();
  // NF links point strictly forward, and the last segment points back to the first.
  for(let i=0;i<n;i++)if(head[i]<0&&next[i]>=0){
    let right=end[i],j=i;
    while(next[j]>=0){j=next[j];right=Math.max(right,end[j]);}
    const last=j,size=right-start[i];
    j=i;
    do{
      const mate=j===last?i:next[j];
      mateRef[j]=slice.id;matePos[j]=start[mate];
      flag[j]|=(flag[mate]&16?32:0)|(flag[mate]&4?8:0);
      tlen[j]=j===i?size:-size;
      j=mate;
    }while(j!==i);
  }
  return {n,start,end,flag,mapq,mateRef,matePos,tlen,cigarOff,cigar:Uint32Array.from(ops),seqOff,seq:seq.result(),qual:qual.result(),nameOff,names:names.result(),tagOff,tags:tags.result(),truncated:false};
}
