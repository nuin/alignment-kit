export class Lru<V>{
  private m=new Map<string,V>();private z=new Map<string,number>();private _b=0;
  get bytes():number{return this._b;}
  constructor(readonly max:number,private size:(v:V)=>number){}
  get(k:string):V|undefined{const v=this.m.get(k);if(v===undefined)return undefined;this.m.delete(k);this.m.set(k,v);return v;}
  set(k:string,v:V):void{
    this.delete(k);const n=this.size(v);if(n>this.max)return;
    this.m.set(k,v);this.z.set(k,n);this._b+=n;
    for(const [o] of this.m){if(this._b<=this.max)break;this.delete(o);}
  }
  delete(k:string):void{if(!this.m.delete(k))return;this._b-=this.z.get(k)!;this.z.delete(k);}
}
