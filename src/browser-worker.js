import { TrackHost, transferList } from './browser/host';
const host=new TrackHost(),jobs=new Map();
let policy={};
const wire=(e)=>e instanceof Error||(e&&typeof e==='object')?{name:e.name||'Error',message:String(e.message),...(e.name==='BrowserTrackError'?{code:e.code,fix:e.fix,trackId:e.trackId}:{})}:{name:'Error',message:String(e)};
self.onmessage = async ({data}) => {
  const {id,kind}=data;
  if(kind==='policy'){policy=data.policy;return;}
  if(kind==='cancel'){jobs.get(data.id)?.abort();return;}
  if(kind==='close'){host.close(data.track);return;}
  if(kind==='assembly'){host.assembly(data.assembly);return;}
  const c=new AbortController();jobs.set(id,c);
  try {
    let result;
    if(kind==='open') result=await host.open(data.track,policy);
    else if(kind==='fetch') result=await host.fetch(data.job,c.signal);
    else if(kind==='detail') result=await host.detail(data.track,data.item,c.signal);
    else throw new Error('Unknown worker request.');
    self.postMessage({id,result},transferList(result));
  } catch(error) { self.postMessage({id,error:wire(error)}); }
  finally { jobs.delete(id); }
};
