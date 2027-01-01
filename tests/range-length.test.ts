import {afterEach,expect,it,vi} from 'vitest';
import {open} from '../src/formats/source';
import {byteSource} from '../src/genome/source';

afterEach(()=>vi.unstubAllGlobals());
for(const read of [open,byteSource]){
  for(const length of ['bytes */1234',null]){
    it(read.name+' keeps the file readable after an initial unsatisfiable range '+length,async()=>{
      const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:416,headers:length?{'Content-Range':length}:{}}))
        .mockImplementation(async()=>new Response(new Uint8Array(1234).fill(7)));
      vi.stubGlobal('fetch',fetch);
      const source=read('https://example.test/data');
      expect(await source.read(65536,65540)).toHaveLength(0);
      expect(await source.size()).toBe(1234);
      if(length)expect(fetch).toHaveBeenCalledTimes(1);
      expect(Array.from(await source.read(0,2))).toEqual([7,7]);
    });
  }
}
