import { openSynteny, windowOf, summaryOf, cigarOf, newSession } from './synteny/load';
const ses=newSession();
const bufs=(r)=>{
  const s=new Set(),add=(v)=>{if(ArrayBuffer.isView(v))s.add(v.buffer);};
  if(r&&typeof r==='object')for(const v of Object.values(r)){add(v);if(v&&typeof v==='object'&&!ArrayBuffer.isView(v)&&!Array.isArray(v))for(const x of Object.values(v))add(x);}
  return [...s];
};
self.onmessage = async ({data}) => {
  const {id,kind}=data;
  if(kind==='cancel'){ses.gen++;return;}
  try {
    let result;
    if(kind==='open') result=await openSynteny(data.sources,ses,data.net,(bytes)=>self.postMessage({id,progress:bytes}));
    else if(kind==='query') result=await windowOf(ses,data.side,data.contig,data.start,data.end,data.max,data.fit);
    else if(kind==='summary') result=await summaryOf(ses);
    else if(kind==='cigar') result=await cigarOf(ses,data.line);
    else throw new Error('Unknown worker request.');
    self.postMessage({id,result},bufs(result));
  } catch(error) { self.postMessage({id,error:error instanceof Error?error.message:String(error)}); }
};
