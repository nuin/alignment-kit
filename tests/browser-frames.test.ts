// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {LIGHT as c,readColors} from '../src/browser/colors';
import {checkConfig} from '../src/browser/config';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import type {BrowserTrackError} from '../src/formats/errors';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const SYN=['##gff-version 3',
  'synth1\tsynth\tmRNA\t1206501\t1221000\t.\t-\t.\tID=SYN4-201;Parent=gene:SYN4',
  'synth1\tsynth\tmRNA\t1221901\t1223700\t.\t+\t.\tID=SYN6-AS1;Parent=gene:SYN6',''].join('\n');
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','syn.sizes':te.encode('synth1\t2000000\n'),'syn.gff3':te.encode(SYN)};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const track=(name:string)=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name:string)=>track(name).querySelector('[data-sub]')!.textContent!;
  const states:BrowserState[]=[],errors:BrowserTrackError[]=[];b.on('state',s=>states.push(s));b.on('error',e=>errors.push(e));
  const dialog=(name:string)=>$<HTMLElement>(`[role=dialog][aria-label="${name}"]`);
  return {b,el,root,$,$$,btn,track,sub,states,errors,dialog,ruler:$$('.ak-ruler')[1]};
}
import {aa,codons,CODE1} from '../src/browser/codons';
import {cleanState,readHash,writeHash} from '../src/browser/session';
import type {SequenceData} from '../src/browser/data/types';

// NCBI genetic code table 1, as the page prints it: the AAs line over the Base1, Base2 and Base3 lines.
const NCBI={AAs:'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG',B1:'TTTTTTTTTTTTTTTTCCCCCCCCCCCCCCCCAAAAAAAAAAAAAAAAGGGGGGGGGGGGGGGG',B2:'TTTTCCCCAAAAGGGGTTTTCCCCAAAAGGGGTTTTCCCCAAAAGGGGTTTTCCCCAAAAGGGG',B3:'TCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAG'};
type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'other'}|{k:'text';s:string;x:number;y:number;fill:string};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(){this.calls.push({k:'other'});}
  path(){this.calls.push({k:'other'});}
  text(s:string,x:number,y:number,o:TextOpts){this.calls.push({k:'text',s,x,y,fill:o.fill});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  get texts(){return this.calls.filter((q):q is Extract<Call,{k:'text'}>=>q.k==='text');}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
}
const win=(start:number,end:number,width:number,len=12000):ViewWindow=>({contig:'c',start,end,width,len});
const sq=(s:string,start=0):SequenceData=>({type:'sequence',start,end:start+s.length,truncated:false,seq:s});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const dr=(s:SequenceData,v:ViewWindow,frames?:0|3|6)=>{const p=new Rec();drawTrack(p,s,v,200,{frames},c);return p;};
const rc=(s:string)=>[...s].reverse().map(x=>({A:'T',C:'G',G:'C',T:'A'}[x]??'N')).join('');

describe('codons',()=>{
  it('CODE1 matches NCBI table 1',()=>{
    expect(CODE1).toBe(NCBI.AAs);
    for(let i=0;i<64;i++)expect(aa(NCBI.B1[i]+NCBI.B2[i]+NCBI.B3[i]),NCBI.B1[i]+NCBI.B2[i]+NCBI.B3[i]).toBe(NCBI.AAs[i]);
    expect(aa('ATG')).toBe('M');for(const s of ['TAA','TAG','TGA'])expect(aa(s)).toBe('*');
    expect(aa('TGG')).toBe('W');expect(aa('atg')).toBe('M');expect(aa('ANG')).toBe('X');expect(aa('AUG')).toBe('X');expect(aa('AT')).toBe('X');
  });
  it('a forward frame k starts codons at 1-based p with (p - k) mod 3 = 0, for any window start',()=>{
    for(const at of [0,1,2,1_000_001])for(const k of [1,2,3] as const){
      const s='ACGT'.repeat(10),cs=codons(s,at,k,1,5e6);
      expect(cs.length).toBeGreaterThan(0);
      for(const x of cs){expect((x.start+1-k)%3,`${at} ${k}`).toBe(0);expect(x.start).toBeGreaterThanOrEqual(at);expect(x.start+3).toBeLessThanOrEqual(at+s.length);expect(x.aa).toBe(aa(s.slice(x.start-at,x.start-at+3)));}
      expect(cs[0].start-at).toBeLessThan(3);expect(at+s.length-(cs[cs.length-1].start+3)).toBeLessThan(3);
      for(let i=1;i<cs.length;i++)expect(cs[i].start-cs[i-1].start).toBe(3);
    }
  });
  it('reverse frame 1 starts at the last base of the contig, for L = 12,000 and 12,001',()=>{
    for(const L of [12000,12001]){
      const s='ACGTTGCAAC'.repeat(3),at=L-s.length,cs=codons(s,at,1,-1,L);
      expect(cs[cs.length-1].start+2).toBe(L-1);
      for(const k of [1,2,3] as const)for(const x of codons(s,at,k,-1,L)){
        expect((L-(x.start+2+1)-k+1)%3,`${L} ${k}`).toBe(0);
        expect(x.aa).toBe(aa(rc(s.slice(x.start-at,x.start-at+3))));
      }
    }
    // A window in the middle of the contig and a reverse codon cut at both ends.
    const cs=codons('AAACCCGGGTTT',100,2,-1,12000);for(const x of cs){expect(x.start).toBeGreaterThanOrEqual(100);expect(x.start+3).toBeLessThanOrEqual(112);}
  });
  it('partial codons at both ends are absent and a short sequence gives none',()=>{
    expect(codons('AT',0,1,1,10)).toEqual([]);expect(codons('ATGA',0,1,1,10)).toEqual([{start:0,aa:'M'}]);expect(codons('ATGA',1,1,1,10)).toEqual([]);
    expect(codons('',0,1,-1,10)).toEqual([]);
  });
});

describe('frames: drawing',()=>{
  const s='ATGAAATAGCCCTAACGCGT';
  it('frames 0 and undefined draw exactly as release 1',()=>{
    const a=dr(sq(s),win(0,20,140)),b=dr(sq(s),win(0,20,140),0);expect(b.calls).toEqual(a.calls);expect(a.texts).toHaveLength(40);
  });
  it('3 frames give +1 to +3 above the strand rows, 6 frames add -1 to -3 below, at pitch textSm + 4',()=>{
    const p=dr(sq(s),win(0,20,160),3),lab=p.texts.filter(t=>/^[+-]\d$/.test(t.s));
    expect(lab.map(t=>t.s)).toEqual(['+1','+2','+3']);expect(lab[1].y-lab[0].y).toBe(c.textSm+4);expect(lab[2].y-lab[1].y).toBe(c.textSm+4);
    const q=dr(sq(s),win(0,20,160),6),l6=q.texts.filter(t=>/^[+-]\d$/.test(t.s));expect(l6.map(t=>t.s)).toEqual(['+1','+2','+3','-1','-2','-3']);
    expect(l6[3].y-l6[2].y).toBe(3*(c.textSm+4));expect(l6[4].y-l6[3].y).toBe(c.textSm+4);
    // The forward row is the 4th lane and the reverse row the 5th: letters sit at lane top + textSm + 1.
    const pt=c.textSm+4,fw=q.texts.filter(t=>t.s==='A'&&t.x===4&&t.fill===c.base.A),rv=q.texts.filter(t=>t.s==='T'&&t.x===4&&t.fill===c.base.T);
    expect(fw.map(t=>t.y)).toEqual([3*pt+c.textSm+1]);expect(rv.map(t=>t.y)).toEqual([4*pt+c.textSm+1]);
  });
  it('frame rows carry the amino acids; ATG is a start block and a stop is a stop block',()=>{
    const p=dr(sq(s),win(0,20,160),3);
    expect(p.rects.filter(r=>r.fill===c.codon.start)).toHaveLength(1);expect(p.rects.filter(r=>r.fill===c.codon.stop).length).toBe(3);
    expect(p.texts.filter(t=>t.fill===c.ink).map(t=>t.s).join('')).toContain('M');
  });
  it('neutral codon blocks draw at half alpha so a highlight band shows through; start and stop stay opaque',()=>{
    const p=dr(sq(s),win(0,20,160),3),neutral=p.rects.filter(r=>r.fill===c.line||r.fill===c.panel);
    expect(neutral.length).toBeGreaterThan(0);expect(neutral.every(r=>r.a===0.5)).toBe(true);
    expect(p.rects.filter(r=>r.fill===c.codon.start||r.fill===c.codon.stop).every(r=>r.a===undefined)).toBe(true);
  });
  it('letters draw at 4 px per base, only start and stop blocks at 2, nothing below 0.5',()=>{
    const at4=dr(sq(s),win(0,20,80),3),at2=dr(sq(s),win(0,20,40),3),lo=dr(sq(s),win(0,20,9),3);
    expect(at4.texts.some(t=>t.fill===c.ink&&/^[A-Z*]$/.test(t.s))).toBe(true);
    expect(at2.texts.filter(t=>t.fill===c.ink)).toHaveLength(0);expect(at2.rects.some(r=>r.fill===c.codon.start)).toBe(true);expect(at2.rects.some(r=>r.fill===c.codon.stop)).toBe(true);
    expect(at2.rects.filter(r=>r.fill===c.line||r.fill===c.panel)).toHaveLength(0);
    expect(lo.calls).toHaveLength(0);
    const at3=dr(sq(s),win(0,20,79),3);expect(at3.texts.some(t=>t.fill===c.ink&&/^[A-Z*]$/.test(t.s))).toBe(false);
  });
  it('a window that cuts a codon draws only the codons whole in the data',()=>{
    const p=dr(sq(s,1),win(0,21,84,12000),3),sc=4,ex=([1,2,3] as const).flatMap(k=>codons(s,1,k,1,12000)).map(q=>({s:q.aa,x:q.start*sc+1.5*sc-0.5}));
    const got=p.texts.filter(t=>t.fill===c.ink).map(t=>({s:t.s,x:t.x})),key=(a:{s:string;x:number})=>a.x*100+a.s.charCodeAt(0);
    expect(got.sort((a,b)=>key(a)-key(b))).toEqual(ex.sort((a,b)=>key(a)-key(b)));
    expect(p.rects.filter(r=>r.fill===c.line||r.fill===c.panel||r.fill===c.codon.start||r.fill===c.codon.stop&&r.w>0).every(r=>r.x>=3.9)).toBe(true);
  });
  it('an X codon and soft-masked bases translate',()=>{
    const p=dr(sq('atgNNNtaa'),win(0,9,90),3);const l=p.texts.filter(t=>t.fill===c.ink).map(t=>t.s);expect(l).toEqual(expect.arrayContaining(['M','X','*']));
  });
  it('drawTrack pushes only seq to the legend, with or without frames',()=>{
    const r0=drawTrack(new Rec(),sq(s),win(0,20,160),200,{},c),r3=drawTrack(new Rec(),sq(s),win(0,20,160),200,{frames:3},c);
    expect(r0.legend).toEqual(['seq']);expect(r3.legend).toEqual(['seq']);
  });
});

describe('frames: tokens',()=>{
  const lum=(hex:string)=>{const h=hex.length===4?'#'+[...hex.slice(1)].map(x=>x+x).join(''):hex,k=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const css=readFileSync('src/browser/style.css','utf8');
  it('ink on --ak-codon-start and --ak-codon-stop is at least 4.5:1 in light and dark',()=>{
    const get=(name:string,from:number)=>new RegExp('--ak-'+name+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
    const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto');
    for(const [from,ink] of [[0,'#243447'],[dark,'#e3ecf5'],[auto,'#e3ecf5']] as const)for(const t of ['codon-start','codon-stop'])expect(ratio(ink,get(t,from)),`${t} ${from}`).toBeGreaterThanOrEqual(4.5);
    expect(c.codon.start).toBe(/--ak-codon-start:(#[0-9a-f]+)/.exec(css)![1]);expect(c.codon.stop).toBe(/--ak-codon-stop:(#[0-9a-f]+)/.exec(css)![1]);
    expect(c.ink).toBe('#243447');
  });
});

describe('ideogram: tokens',()=>{
  const lum=(hex:string)=>{const h=hex.length===4?'#'+[...hex.slice(1)].map(x=>x+x).join(''):hex,k=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const css=readFileSync('src/browser/style.css','utf8'),dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto'),T=['band','band-acen','band-var'];
  const get=(name:string,from:number)=>new RegExp('--ak-'+name+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
  it('readColors falls back to the light values of the stylesheet',()=>{
    const e=document.createElement('div');document.body.append(e);const k=readColors(e);
    expect([k.band,k.bandAcen,k.bandVar]).toEqual(['#44566b','#b4566c','#8b97a6']);expect(T.map(t=>get(t,0))).toEqual(['#44566b','#b4566c','#8b97a6']);expect([c.band,c.bandAcen,c.bandVar]).toEqual(T.map(t=>get(t,0)));
    e.style.setProperty('--ak-band','#111111');e.style.setProperty('--ak-band-acen','#222222');e.style.setProperty('--ak-band-var','#333333');const o=readColors(e);expect([o.band,o.bandAcen,o.bandVar]).toEqual(['#111111','#222222','#333333']);
  });
  it('the dark and auto groups hold the same 3 dark values, once each',()=>{
    for(const from of [dark,auto])expect(T.map(t=>get(t,from))).toEqual(['#c3d2e2','#e0899c','#6b7a8c']);
    expect(dark).toBeGreaterThan(0);expect(auto).toBeGreaterThan(dark);for(const t of T)expect(css.match(new RegExp('--ak-'+t+':','g'))).toHaveLength(3);
  });
  it('--ak-band and --ak-band-acen reach 3:1 on --ak-bg in light, dark and auto',()=>{
    for(const [from,bg] of [[0,'#fff'],[dark,'#172333'],[auto,'#172333']] as const){
      expect(get('bg',from)).toBe(bg);for(const t of ['band','band-acen'])expect(ratio(get(t,from),bg),`${t} ${from}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('src/tokens.json holds no band token',()=>{expect(readFileSync('src/tokens.json','utf8')).not.toContain('band');});
});

describe('frames: a value that checkConfig reports is not applied',()=>{
  for(const bad of ['3',4] as const)it(`assembly.sequence.frames ${JSON.stringify(bad)} gives the error, a 24 px track and no frames in the state`,async()=>{
    const m=await mk({locus:'chr1:1-100',assembly:{sequence:{url:H+'ref.2bit',frames:bad as never}}});await new Promise(r=>setTimeout(r,0));
    expect(m.errors.map(e=>e.message)).toEqual([`assembly.sequence.frames: ${JSON.stringify(bad)} is not 0, 3 or 6`]);
    expect(m.track('Sequence').style.getPropertyValue('--h')).toBe('24px');expect(JSON.stringify(m.b.getState())).not.toContain('frames');
  });
  it('a track config with frames 4 draws no frames',async()=>{
    const m=await mk({locus:'chr1:1-100',tracks:[{url:H+'genes.gff3.gz',name:'Genes',frames:4 as never}]});expect(m.b.getState().tracks.find(t=>t.id!==m.b.getState().tracks[0].id)).not.toHaveProperty('frames');
  });
});
describe('frames: option, menu, state',()=>{
  const radios=(m:HTMLElement,g:string)=>[...m.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)];
  const H1=(m:Awaited<ReturnType<typeof mk>>,n='Sequence')=>m.track(n).style.getPropertyValue('--h');
  const menu=async(m:Awaited<ReturnType<typeof mk>>)=>{m.track('Sequence').querySelector<HTMLElement>('.ak-more')!.click();await frame();return m.$<HTMLElement>('[role=dialog][aria-label="Sequence track menu"]')!;};
  it('the sequence menu has a Translation radiogroup: Off, 3 frames, 6 frames',async()=>{
    const m=await mk({locus:'chr1:1-100'}),d=await menu(m);
    expect(radios(d,'Translation').map(x=>x.textContent)).toEqual(['Off','3 frames','6 frames']);expect(radios(d,'Translation')[0].getAttribute('aria-checked')).toBe('true');
    expect(H1(m)).toBe('24px');
    radios(d,'Translation')[1].click();expect(H1(m)).toBe('80px');expect(m.b.getState().tracks.find(t=>t.id)!.frames).toBe(3);
    radios(d,'Translation')[2].click();expect(H1(m)).toBe('128px');radios(d,'Translation')[0].click();expect(H1(m)).toBe('24px');expect(JSON.stringify(m.b.getState())).not.toContain('frames');
  });
  it('one Translation toggle emits one state event with the final height',async()=>{
    const m=await mk({locus:'chr1:1-100'}),d=await menu(m),n=m.states.length;
    radios(d,'Translation')[1].click();expect(m.states.length).toBe(n+1);expect(m.states[n].tracks[0]).toMatchObject({frames:3,height:80});
    radios(d,'Translation')[0].click();expect(m.states.length).toBe(n+2);expect(m.states[n+1].tracks[0]).toMatchObject({height:24});
  });
  it('large size gives 90 and 144 px',async()=>{
    const m=await mk({locus:'chr1:1-100',size:'large'}),d=await menu(m);
    radios(d,'Translation')[1].click();expect(H1(m)).toBe('90px');radios(d,'Translation')[2].click();expect(H1(m)).toBe('144px');
  });
  it('setSize moves a sequence track with frames at its default height to the default of the new size, and leaves a resized one',async()=>{
    const m=await mk({locus:'chr1:1-100',assembly:{sequence:{url:H+'ref.2bit',frames:6}}}),n=m.states.length;
    m.b.setSize('large');expect(H1(m)).toBe('144px');expect(m.states.length).toBe(n+1);expect(m.states[n].tracks[0]).toMatchObject({frames:6,height:144});
    m.b.setSize('compact');expect(H1(m)).toBe('128px');
    const r=await mk({locus:'chr1:1-100',assembly:{sequence:{url:H+'ref.2bit',frames:3,height:50}}});r.b.setSize('large');expect(r.track('Sequence').style.getPropertyValue('--h')).toBe('50px');
  });
  it('a config frames without a height starts at that default; an explicit height wins',async()=>{
    const a=await mk({locus:'chr1:1-100',assembly:{sequence:{url:H+'ref.2bit',frames:6}}});expect(H1(a)).toBe('128px');
    const b=await mk({locus:'chr1:1-100',assembly:{sequence:{url:H+'ref.2bit',frames:3,height:50}}});expect(b.track('Sequence').style.getPropertyValue('--h')).toBe('50px');
  });
  it('frames round-trips through getState, the hash and setState, and cleanState drops bad values',async()=>{
    const m=await mk({locus:'chr1:1-100'}),d=await menu(m);radios(d,'Translation')[1].click();
    const st=m.b.getState();expect(st.tracks[0].frames).toBe(3);
    expect(readHash(writeHash(st,''))!.tracks[0].frames).toBe(3);
    const id=st.tracks[0].id,base={v:1,locus:'chr1:1-100'};
    expect(cleanState({...base,tracks:[{id,visible:true,height:80,frames:6}]})!.tracks[0].frames).toBe(6);
    expect(cleanState({...base,tracks:[{id,visible:true,height:80,frames:0}]})!.tracks[0].frames).toBe(0);
    for(const bad of [4,'3',null,3.5,-3])expect(cleanState({...base,tracks:[{id,visible:true,height:80,frames:bad}]})!.tracks[0]).not.toHaveProperty('frames');
    const m2=await mk({locus:'chr1:1-100'});m2.b.setState({...st});await until(()=>H1(m2)!==''&&m2.b.getState().tracks[0].frames===3);
  });
  it('setState keeps the height of a resized sequence track with frames',async()=>{
    const m=await mk({locus:'chr1:1-100'}),d=await menu(m);radios(d,'Translation')[1].click();
    const hb=d.querySelector<HTMLInputElement>('input[aria-label="Height in px"]')!;hb.value='200';hb.dispatchEvent(new Event('change',{bubbles:true}));
    const st=m.b.getState();expect(st.tracks[0]).toMatchObject({frames:3,height:200});
    const m2=await mk({locus:'chr1:1-100'});m2.b.setState(st);expect(H1(m2)).toBe('200px');expect(m2.b.getState().tracks[0]).toMatchObject({frames:3,height:200});
  });
  it('toggling frames makes no fetch',async()=>{
    const m=await mk({locus:'chr1:1-100'});await until(()=>/bases|^2bit|Sequence/.test(m.sub('Sequence'))&&!m.track('Sequence').querySelector('[role=progressbar]'));
    const orig=globalThis.fetch;let n=0;vi.stubGlobal('fetch',(...a:Parameters<typeof fetch>)=>{n++;return orig(...a);});
    const d=await menu(m);radios(d,'Translation')[1].click();await frame();await frame();radios(d,'Translation')[2].click();await frame();await frame();radios(d,'Translation')[0].click();await frame();
    expect(n).toBe(0);
  });
  it('the legend is seq with frames 0 and seq, start, stop with frames 3, and follows only the option',async()=>{
    const m=await mk({locus:'chr1:1-100'}),keys=()=>m.$$('.ak-legend [data-key]').map(x=>x.dataset.key);
    await until(()=>keys().length>0);expect(keys()).toEqual(['seq']);
    const d=await menu(m);radios(d,'Translation')[1].click();await until(()=>keys().length===3);expect(keys()).toEqual(['seq','start','stop']);
    const n0=m.$('.ak-legend')!.innerHTML;m.b.setLocus('chr1:50-150');await frame();await frame();expect(keys()).toEqual(['seq','start','stop']);expect(m.$('.ak-legend')!.innerHTML).toBe(n0);
    radios(d,'Translation')[0].click();await until(()=>keys().length===1);
  });
  it('checkConfig reports frames values other than 0, 3 and 6 with the accepted values',()=>{
    const e=checkConfig({tracks:[{url:H+'a.2bit',frames:4 as never},'x.bam',{url:H+'b.2bit',frames:'3' as never},{url:H+'c.2bit',frames:6}]});
    expect(e).toHaveLength(2);expect(e[0]).toMatchObject({code:'format',trackId:'config'});expect(e[0].message).toBe('tracks[0].frames: 4 is not 0, 3 or 6');
    expect(e[1].message).toBe('tracks[2].frames: "3" is not 0, 3 or 6');expect(e[0].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/ref.2bit', frames: 3 }]");
    const as=checkConfig({assembly:{sequence:{url:H+'r.2bit',frames:5 as never}}})[0];expect(as.message).toBe('assembly.sequence.frames: 5 is not 0, 3 or 6');
    expect(as.fix).toBe("Set assembly like this:\nassembly: { sequence: { url: 'https://data.example.org/ref.2bit', frames: 3 } }");
    expect(checkConfig({tracks:[{url:H+'a.2bit',frames:0},{url:H+'a.2bit',frames:3}]})).toEqual([]);
  });
});
