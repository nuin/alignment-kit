import {rmSync} from 'node:fs';
import {link,lstat,mkdir,mkdtemp,open,rename,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {CliError,M} from './msg';

interface Output{name:string;dest:string;tmp?:string;previous?:string}
const code=(e:unknown)=>(e as NodeJS.ErrnoException).code??String(e);

/** Stage inside the target filesystem. Keep displaced files until browser.json is installed. */
export function outputs(dir:string,shown:string,force:boolean,inputs:string[]){
  const files:Output[]=[];
  let stage='',installing=false,interrupted=false,keep=false;
  const fail=(name:string,e:unknown)=>new CliError(M.cantWrite(`${shown}/${name}`,code(e)));
  const stop=()=>{
    if(installing){interrupted=true;return;}
    if(stage)rmSync(stage,{recursive:true,force:true});
    process.exit(130);
  };
  process.on('SIGINT',stop);process.on('SIGTERM',stop);

  // No data means that this is an obsolete index to remove during installation.
  async function put(name:string,data?:Uint8Array){
    const dest=join(dir,name),label=`${shown}/${name}`;
    try{
      const old=await lstat(dest,{bigint:true}).catch(e=>{if(code(e)!=='ENOENT')throw e;});
      if(old){
        if(!force)throw new CliError(M.exists(label));
        if(!old.isFile())throw fail(name,'expected a regular file');
        for(const input of inputs){
          const s=await stat(input,{bigint:true});
          if(s.dev===old.dev&&s.ino===old.ino)throw new CliError(M.sameIn(label));
        }
      }else if(!data)return;
      if(!stage){await mkdir(dir,{recursive:true});stage=await mkdtemp(join(dir,'.prep.tmp-'));}
      const tmp=data?join(stage,name):undefined;
      if(tmp&&data){
        const h=await open(tmp,'wx',old?Number(old.mode)&0o777:0o666);
        try{await h.writeFile(data);}finally{await h.close();}
      }
      files.push({name,dest,tmp,...old?{previous:join(stage,'old-'+files.length)}:{}});
    }catch(e){if(e instanceof CliError)throw e;throw fail(name,e);}
  }

  async function install(){
    installing=true;
    let name='';
    const undo:(()=>Promise<void>)[]=[];
    try{
      for(const f of files){
        name=f.name;
        const {dest,previous,tmp}=f;
        if(previous){
          await rename(dest,previous);
          undo.push(()=>rename(previous,dest));
        }
        if(tmp){
          if(force)await rename(tmp,dest);
          else await link(tmp,dest);
          if(!previous)undo.push(()=>rm(dest,{force:true}));
        }
        if(interrupted)throw new Error('interrupted');
      }
    }catch(e){
      for(const restore of undo.reverse()){
        try{await restore();}catch{keep=true;}
      }
      throw fail(name,keep?`${code(e)}, rollback incomplete, recover files in ${stage}`:e);
    }
  }

  async function close(){
    try{if(stage&&!keep)await rm(stage,{recursive:true,force:true});}
    finally{process.off('SIGINT',stop);process.off('SIGTERM',stop);}
    if(interrupted&&!keep)process.exit(130);
  }
  return {put,install,close};
}
