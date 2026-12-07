import { TrackHost } from './browser/host';
import { transferList } from './browser/host-util';
const host=new TrackHost(),jobs=new Map();
let policy={};
const wire=(e)=>e instanceof Error||(e&&typeof e==='object')?{name:e.name||'Error',message:String(e.message),...(e.name==='BrowserTrackError'?{code:e.code,fix:e.fix,trackId:e.trackId}:{})}:{name:'Error',message:String(e)};
self.onmessage = async ({data}) => {
  const {id,kind}=data;
  if(kind==='policy'){policy=data.policy;return;}
  if(kind==='cancel'){jobs.get(data.id)?.abort();return;}
  if(kind==='close'){host.close(data.track);return;}
  if(kind==='assembly'){host.assembly(data.assembly);return;}
  if(kind==='index'){host.names(data.names,policy);return;}
  const c=new AbortController();jobs.set(id,c);
  // At most about 100 progress messages a job: one per 1% of the plan, per 1 MiB while the plan is unknown, and one when the plan is reached.
  let at=-1,of=-1;
  const say=data.progress?(read,total)=>{if(total===of&&(read===at||((total?read<total:true)&&read-at<(total?total/100:1048576))))return;at=read;of=total;self.postMessage({id,kind:'progress',read,total});}:undefined;
  try {
    let result;
    if(kind==='open') result=await host.open(data.track,policy,say);
    else if(kind==='fetch') result=await host.fetch(data.job,c.signal,say);
    else if(kind==='detail') result=await host.detail(data.track,data.item,c.signal);
    else if(kind==='names') result=await host.search(data.q,data.limit,c.signal);
    else throw new Error('Unknown worker request.');
    self.postMessage({id,result},transferList(result));
  } catch(error) { self.postMessage({id,error:wire(error)}); }
  finally { jobs.delete(id); }
};
