import type {VariantClass,VcfRecord} from '../../formats/vcf';
/** `cls` codes of `variantArrays`, by index. */
export const VARIANT_CLASSES:readonly VariantClass[]=['snv','mnv','ins','del','sv','bnd'];
/** Start, end (0-based half-open) and class code of each record. */
export function variantArrays(r:VcfRecord[]):{start:Int32Array;end:Int32Array;cls:Uint8Array}{
  return {start:Int32Array.from(r,v=>v.start),end:Int32Array.from(r,v=>v.end),cls:Uint8Array.from(r,v=>VARIANT_CLASSES.indexOf(v.cls))};
}
