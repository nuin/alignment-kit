import {CliError,fmt,M,T} from './msg';
export interface Io{out:(s:string)=>void;err:(s:string)=>void;cwd:string;connect?:(u:URL)=>{host:string;port:number;tls:boolean}}
type Cmd=(argv:string[],io:Io)=>Promise<number>;
/** Command table; Tasks 6, 9 and 10 add `prep`, `check` and `import`. */
export const CMDS:Record<string,Cmd>={};
const NAMES=['prep','check','import'];
export async function run(argv:string[],io:Io):Promise<number>{
  const debug=argv.includes('--debug'),a=argv.filter(x=>x!=='--debug'),c=a[0];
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
