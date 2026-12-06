// Writes src/tokens.json, the family design tokens, into src/style.css and src/browser/style.css between /* tokens:start */ and /* tokens:end */. A `fallback` token is never declared, so a value set on an ancestor still reaches the viewer: every var() that reads it gets the JSON value as its fallback. `--check` writes nothing and exits 1 when a file differs.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export const files=['src/style.css','src/browser/style.css'];
const chunk=(tokens,indent)=>{
  const items=Object.entries(tokens).map(([k,v])=>`${k}:${v};`),lines=[];
  for(let i=0;i<items.length;i+=6)lines.push(indent+items.slice(i,i+6).join(''));
  return lines.join('\n');
};
/** The text with every marked block rewritten from tokens: 1st block light, 2nd dark, 3rd dark again (the auto rule). */
export function sync(text,tokens) {
  const sets=[tokens.light,tokens.dark,tokens.dark];let n=0;
  const out=text.replace(/^([ \t]*)\/\* tokens:start \*\/\n(?:(?![ \t]*\/\* tokens:end).*\n)*[ \t]*\/\* tokens:end \*\//gm,(_,indent)=>{
    const set=sets[n++];if(!set)throw new Error('more than 3 token blocks');
    return `${indent}/* tokens:start */\n${chunk(set,indent)}\n${indent}/* tokens:end */`;
  });
  if(n!==3)throw new Error(`expected 3 token blocks, found ${n}`);
  return Object.entries(tokens.fallback??{}).reduce((t,[k,v])=>{
    const re=new RegExp(`var\\(${k}(?:,[^)]*)?\\)`,'g');if(!re.test(t))throw new Error(`no var(${k}) to give a fallback`);
    return t.replace(re,`var(${k},${v})`);
  },out);
}
export function run(check) {
  const tokens=JSON.parse(readFileSync('src/tokens.json','utf8')),stale=[];
  for(const f of files){
    const now=readFileSync(f,'utf8'),next=sync(now,tokens);
    if(next!==now){stale.push(f);if(!check)writeFileSync(f,next);}
  }
  return stale;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const check=process.argv.includes('--check'),stale=run(check);
  if(check&&stale.length){console.error(`Out of date with src/tokens.json: ${stale.join(', ')}. Run npm run sync:tokens.`);process.exit(1);}
  console.log(check?'Tokens in sync.':stale.length?`Updated ${stale.join(', ')}.`:'Tokens already in sync.');
}
