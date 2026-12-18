export type DT={files?:Iterable<File>;items?:Iterable<{kind:string;getAsFile():File|null}>;types?:Iterable<string>};
/** The files of a drag or drop. A page sees no names before the drop, so a dragover may give none. */
export function filesOf(dt:DT|null|undefined):File[]{
  if(!dt)return [];const f=[...dt.files??[]];if(f.length)return f;
  return [...dt.items??[]].flatMap(i=>{const x=i.kind==='file'?i.getAsFile():null;return x?[x]:[];});
}
export const isFiles=(dt:DT|null|undefined)=>!!dt&&[...dt.types??[]].includes('Files');
