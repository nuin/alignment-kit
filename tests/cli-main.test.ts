// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {CMDS,run} from '../src/browser-cli/main';
import {CliError,fmt} from '../src/browser-cli/msg';
import {err,line} from '../src/browser/msg';
import {BrowserTrackError} from '../src/formats/errors';
const io=()=>{const o:string[]=[],e:string[]=[];return {o,e,io:{out:(s:string)=>{o.push(s);},err:(s:string)=>{e.push(s);},cwd:'/'}};};
const EX=['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'];
describe('cli main',()=>{
  it('prints usage with one example per command for no command, -h and --help',async()=>{
    for(const a of [[],['-h'],['--help']]){const t=io();expect(await run(a,t.io)).toBe(0);for(const x of EX)expect(t.o.join('')).toContain(x);expect(t.e).toEqual([]);}
  });
  it('names an unknown command with the command list',async()=>{
    const t=io();expect(await run(['frob'],t.io)).toBe(1);
    expect(t.e.join('')).toBe('genome-browser: frob: not a command\n  Use one of these commands:\n  genome-browser prep -o out genes.gff3\n  genome-browser check https://data.example.org/genes.gff3.gz\n  genome-browser import config.json -o browser.json\n');
  });
  it('routes prep, check and import to their handlers',async()=>{
    expect(Object.keys(CMDS).sort()).toEqual(['check','import','prep']);
    for(const c of ['prep','check','import']){const t=io();expect(await run([c],t.io)).toBe(1);expect(t.e.join('')).toContain('genome-browser: ');expect(t.e.join('')).not.toContain('not a command');}
  });
  it('escapes bidi controls and C1 controls in output and errors',async()=>{
    const real=CMDS.check;CMDS.check=async(_a,x)=>{x.out('a\u202eb\u200ec\u2066d\u2069\u200f\u202a\n');throw new Error('e\u202e');};
    try{const t=io();expect(await run(['check'],t.io)).toBe(1);const all=t.o.join('')+t.e.join('');expect(all).not.toMatch(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/);expect(all).toContain('a\\u202eb\\u200ec\\u2066d\\u2069\\u200f\\u202a\n');expect(t.e.join('')).toContain('e\\u202e');}finally{CMDS.check=real;}
  });
  it('prints no stack trace unless --debug',async()=>{
    const real=CMDS.prep;CMDS.prep=async()=>{throw new Error('boom');};
    try{
      let t=io();expect(await run(['prep'],t.io)).toBe(1);expect(t.e.join('')).toBe('genome-browser: boom\n');
      t=io();expect(await run(['prep','--debug'],t.io)).toBe(1);expect(t.e.join('')).toMatch(/^genome-browser: boom\n.*at /s);
    }finally{CMDS.prep=real;}
  });
  it('prints a CliError through fmt and passes the rest of argv to the handler',async()=>{
    const real=CMDS.check;let got:string[]=[];CMDS.check=async a=>{got=a;throw new CliError({what:'w',cause:'c',fix:'f1\nf2'});};
    try{const t=io();expect(await run(['--debug','check','u'],t.io)).toBe(1);expect(got).toEqual(['u']);expect(t.e.join('')).toBe('genome-browser: w: c\n  f1\n  f2\n');}finally{CMDS.check=real;}
  });
  it('keeps --debug after -- as an argument and strips --debug before it',async()=>{
    const real=CMDS.check;let got:string[]=[];CMDS.check=async a=>{got=a;return 0;};
    try{expect(await run(['check','--debug','--','--debug','x'],io().io)).toBe(0);expect(got).toEqual(['--','--debug','x']);}finally{CMDS.check=real;}
  });
  it('fmt prints no fix line for an empty fix',()=>{expect(fmt({what:'a',cause:'b',fix:''})).toBe('genome-browser: a: b');});
  it('fmt indents fix lines by 2 spaces',()=>{expect(fmt({what:'a',cause:'b',fix:'x\ny'})).toBe('genome-browser: a: b\n  x\n  y');});
  it('err builds a BrowserTrackError whose message is line(m) and fix is m.fix',()=>{
    const m={what:'a',cause:'b',fix:'x\ny'},e=err('format',m,'t1');
    expect(e).toBeInstanceOf(BrowserTrackError);expect(e.message).toBe(line(m));expect(e.fix).toBe('x\ny');expect(e.code).toBe('format');expect(e.trackId).toBe('t1');
  });
});
