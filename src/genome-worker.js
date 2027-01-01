import { loadCohort, queryVariants, newSession } from './genome/load';
let ses=newSession(),staged;
const bufs=(r)=>{
  const s=new Set(),add=(v)=>{if(ArrayBuffer.isView(v))s.add(v.buffer);};
  if(r&&typeof r==='object')for(const v of Object.values(r)){add(v);if(v&&typeof v==='object'&&!ArrayBuffer.isView(v)&&!Array.isArray(v))for(const x of Object.values(v))add(x);}
  return [...s];
};
self.onmessage = async ({data}) => {
  const {id,kind}=data;
  try {
    let result;
    if(kind==='settle'){
      if(staged?.id===id){if(data.accept)ses=staged.session;staged=undefined;}
      return;
    }
    if(kind==='load'&&data.stage){
      // Only the client knows whether this reply still belongs to its current load.
      const session=newSession();
      staged={id,session};
      try {
        result=await loadCohort(data.sources,session);
        self.postMessage({id,result,staged:true},bufs(result));
      } catch(error){if(staged?.id===id)staged=undefined;throw error;}
      return;
    }
    if(kind==='load') result=await loadCohort(data.sources,ses);
    else if(kind==='variants') result=await queryVariants(ses,data.samples,data.contig,data.start,data.end,data.limit);
    else throw new Error('Unknown worker request.');
    self.postMessage({id,result},bufs(result));
  } catch(error) { self.postMessage({id,error:error instanceof Error?error.message:String(error)}); }
};
