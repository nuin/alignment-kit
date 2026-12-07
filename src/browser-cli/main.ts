import {parseArgs} from 'node:util';
import {CliError,fmt,M,T} from './msg';
import {check} from './check';
import {prep} from './prep';
export interface Io{out:(s:string)=>void;err:(s:string)=>void;cwd:string;connect?:(u:URL)=>{host:string;port:number;tls:boolean}}
type Cmd=(argv:string[],io:Io)=>Promise<number>;
/** Command table; Task 10 adds `import`. */
export const CMDS:Record<string,Cmd>={prep,check};
/** Task 10 deletes NAMES and M.notYet together once CMDS holds all three commands. */
const NAMES=['prep','check','import'];
export async function run(argv:string[],io:Io):Promise<number>{
  const tk=parseArgs({args:argv,options:{debug:{type:'boolean'}},strict:false,allowPositionals:true,tokens:true}).tokens??[],
    end=tk.findIndex(t=>t.kind==='option-terminator'),
    drop=new Set(tk.slice(0,end<0?tk.length:end).flatMap(t=>t.kind==='option'&&t.name==='debug'?[t.index]:[])),
    debug=drop.size>0,a=argv.filter((_,i)=>!drop.has(i)),c=a[0];
  try{
    if(c===undefined||c==='-h'||c==='--help'){io.out(T.usage());return 0;}
    const h=CMDS[c];
    if(h)return await h(a.slice(1),io);
    throw new CliError(NAMES.includes(c)?M.notYet(c):M.notCommand(c));
  }catch(e){
    if(e instanceof CliError)io.err(`${fmt(e.m)}\n`);
    else{const x=e as Error;io.err(`genome-browser: ${x?.message??String(e)}\n${debug&&x?.stack?`${x.stack}\n`:''}`);}
    return 1;
  }
}
