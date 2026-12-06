import type {Colors} from '../colors';
import type {AlignmentData} from '../data/types';
import type {Drawn,DrawOpts,LegendKey,Painter,ViewWindow} from '../painter';
import {BASES,ring,scaleLabel} from './util';
const TOP=48,CB=40,CH=34;
/** Coverage over reads. Rows are 10 px (12 px pitch), then 4 (5), then 1. Coverage positions with an allele stack their A, C, G and T counts in base colors. */
export function drawAlignment(p:Painter,d:AlignmentData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const W=v.width,s=W/(v.end-v.start),x=(q:number)=>(q-v.start)*s,cov=d.cov,n=cov.depth.length,used=new Set<LegendKey>();
  if(d.zoom)return;
  if(n){
    let mx=1;const i0=Math.max(0,Math.floor(v.start-cov.start)),i1=Math.min(n,Math.ceil(v.end-cov.start));
    for(let i=i0;i<i1;i++)if(cov.depth[i]>mx)mx=cov.depth[i];
    const cols=s>=1?(i1-i0):Math.ceil(W),top:number[]=[];
    for(let k=0;k<cols;k++){
      let dep=0,xl:number,xr:number;
      if(s>=1){dep=cov.depth[i0+k];xl=x(cov.start+i0+k);xr=xl+s;}
      else{const a=Math.max(i0,Math.floor(v.start-cov.start+k/s)),b=Math.min(i1,Math.max(a+1,Math.ceil(v.start-cov.start+(k+1)/s)));for(let i=a;i<b;i++)if(cov.depth[i]>dep)dep=cov.depth[i];xl=k;xr=k+1;}
      const y=CB-dep/mx*CH;top.push(xl,y,xr,y);
    }
    if(top.length){p.path([top[0],CB,...top,top[top.length-2],CB],null,c.coverage,0.3);p.path(top,c.coverage,null,1,1.25);}
    let lastPx=-1;
    for(let i=i0;i<i1;i++){
      if(!cov.allele[i]||!cov.depth[i])continue;
      const xl=x(cov.start+i),px=Math.floor(xl),w=Math.max(s,1);if(s<1&&px===lastPx)continue;lastPx=px;
      let y=CB;const hh=cov.depth[i]/mx*CH;
      for(let b=1;b<5;b++){const k=cov.counts[4*i+b-1];if(!k)continue;const bh=k/cov.depth[i]*hh;y-=bh;p.rect(xl+(s>=3?0.5:0),y,s>=3?s-1:w,bh,c.base[BASES[b] as 'A']);}
      used.add('bases');
    }
    p.line(0,CB+0.5,W,CB+0.5,c.line);scaleLabel(p,0,mx,c);
  }
  if(o.mode!=='density'){
    const L=d.layout,b=d.batch,rows=L.rows,avail=Math.max(0,h-TOP-6),px=rows*12<=avail?10:rows*5<=avail?4:1,pitch=px===10?12:px===4?5:1,fit=px===1?Math.floor(avail):rows;
    r.hidden=Math.max(0,rows-fit);
    const y=(row:number)=>TOP+row*pitch,show=(k:number)=>L.row[k]>=0&&L.row[k]<fit&&L.row[k]<rows;
    const mq=o.colorBy==='mapq',sc=o.softClips===true;let fwd=false,rev=false,sel:number[]|undefined;
    for(let k=0;k<L.idx.length;k++){
      if(!show(k))continue;
      const i=L.idx[k],xa=x(b.start[i]),xb=x(b.end[i]);if(xb<0||xa>W)continue;
      const re=(b.flag[i]&16)!==0,yy=y(L.row[k]),w=Math.max(xb-xa,1),q=b.mapq[i],long=xb-xa>=12;
      const edge=re?c.strand.revEdge:c.strand.fwdEdge;
      if(mq){
        if(q>=20)p.rect(xa,yy,w,px,c.strand.fwd);
        else if(px<4)p.rect(xa,yy,w,px,q?c.strand.fwdEdge:c.softclip);
        else p.path([xa+0.5,yy+0.5,xa+w-0.5,yy+0.5,xa+w-0.5,yy+px-0.5,xa+0.5,yy+px-0.5],q?c.strand.fwdEdge:c.softclip,c.bg,1,1);
      }else{
        p.rect(xa,yy,w,px,re?c.strand.rev:c.strand.fwd);
        if(long&&px>=4){
          if(px===10){p.rect(xa,yy+px-1.5,w,1.5,edge);p.path(re?[xa,yy,xa-5,yy+5,xa,yy+10]:[xb,yy,xb+5,yy+5,xb,yy+10],null,edge);}
          else p.rect(re?xa:xb-2,yy,2,px,edge);
        }
        if(re)rev=true;else fwd=true;
      }
      if(px>=4){r.hits.push({x:xa,y:yy,w,h:px,key:String(i)});if(o.selected===String(i))sel=[xa,yy,w];}
    }
    if(sel)ring(p,sel[0]-3,sel[1]-3,sel[2]+6,px+6,c);
    if(sc)for(let j=0;j<L.clip.read.length;j++){
      const k=L.clip.read[j];if(!show(k))continue;const xa=x(L.clip.pos[j]),w=L.clip.len[j]*s;if(xa+w<0||xa>W)continue;
      p.rect(xa,y(L.row[k]),Math.max(w,1),px,c.softclip,0.6);used.add('softclip');
    }
    const cells=new Map<number,number>();
    for(let j=0;j<L.mm.read.length;j++){
      const k=L.mm.read[j];if(!show(k))continue;const xa=x(L.mm.pos[j]);if(xa+s<0||xa>W)continue;
      const yy=y(L.row[k]),base=L.mm.base[j],col=c.base[BASES[base] as 'A'];
      if(s>=7){p.rect(xa+0.5,yy,s-1,px,col);if(px>=10)p.text(BASES[base],xa+s/2,yy+px-1.8,{fill:c.bg,font:`600 9px ${c.mono}`,align:'center'});used.add('bases');}
      else if(s>=1){p.rect(xa,yy,Math.max(s,1.5),px,col);used.add('bases');}
      else{const key=L.row[k]*65536+Math.min(65535,Math.max(0,Math.floor(xa)));cells.set(key,(cells.get(key)??0)|1<<base);}
    }
    for(const [key,m] of cells){
      const row=Math.floor(key/65536),X=key-row*65536,one=(m&(m-1))===0;
      if(one){p.rect(X,y(row),1,px,c.base[BASES[31-Math.clz32(m)] as 'A']);used.add('bases');}else{p.rect(X,y(row),1,px,c.mismatch);used.add('mismatch');}
    }
    const dm=L.del,font=`11px ${c.font}`;
    for(let j=0;j<dm.read.length;j++){
      const k=dm.read[j];if(!show(k))continue;const xa=x(dm.pos[j]),w=dm.len[j]*s;if(xa+w<0||xa>W)continue;
      const yy=y(L.row[k]),lh=Math.min(2,px);
      p.rect(xa,yy-(px>=4?0.5:0),w,px+(px>=4?1:0),c.bg);p.rect(xa,yy+(px-lh)/2,w,lh,c.deletion);
      if(w>=12&&px>=10){const t=String(dm.len[j]),tw=p.measure(t,font)+4;p.rect(xa+w/2-tw/2,yy,tw,px,c.bg);p.text(t,xa+w/2,yy+px-1,{fill:c.ink,font,align:'center'});}
      used.add('deletion');
    }
    const sk=L.skip;
    if(sk)for(let j=0;j<sk.read.length;j++){
      const k=sk.read[j];if(!show(k))continue;const xa=x(sk.pos[j]),w=sk.len[j]*s;if(xa+w<0||xa>W)continue;
      const yy=y(L.row[k]);p.rect(xa,yy,w,px,c.bg);p.rect(xa,yy+(px-1)/2,w,1,c.controlLine);
    }
    const im=L.ins;
    for(let j=0;j<im.read.length;j++){
      const k=im.read[j];if(!show(k))continue;const X=x(im.pos[j]);if(X<-4||X>W+4)continue;const yy=y(L.row[k]);
      if(px===10){p.rect(X-1,yy-1,2,px+2,c.insertion);p.rect(X-3.5,yy-1,7,2,c.insertion);p.rect(X-3.5,yy+px-1,7,2,c.insertion);}
      else p.rect(X-0.75,yy,1.5,px,c.insertion);
      used.add('insertion');
    }
    if(fwd)r.legend.push('fwd');if(rev)r.legend.push('rev');
    for(const k of ['bases','mismatch','insertion','deletion','softclip'] as const)if(used.has(k))r.legend.push(k);
    if(r.hidden>0&&p.figure){const t=`+${r.hidden} rows hidden`,font2=`11px ${c.font}`;p.rect(4,h-20,p.measure(t,font2)+12,16,c.bg);p.text(t,10,h-8,{fill:c.muted,font:font2});}
  }else if(used.has('bases'))r.legend.push('bases');
}
