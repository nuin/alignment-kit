// Gzip size of each built entry plus its static chunks against its budget file (bytes): the root package in dist/, then each packages/* folder. Run after `npm run build`.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { sizeRows, sizeTable, overBudget, capBreaches } from './package-tools.mjs';
const targets=[{name:'@nuin/msa-canvas',budget:'scripts/size-budget.json',dist:'dist'},...readdirSync('packages').sort().map(dir=>({name:JSON.parse(readFileSync(`packages/${dir}/package.json`,'utf8')).name,budget:`packages/${dir}/size-budget.json`,dist:`packages/${dir}/dist`}))];
// size-caps.json is the maintainer's: a build or a PR never raises a cap.
let failed=false,total=0;
for(const {name,budget,dist} of targets){
  const limits=JSON.parse(readFileSync(budget,'utf8')),capsFile=budget.replace('size-budget.json','size-caps.json');
  if(existsSync(capsFile))for(const b of capBreaches(limits,JSON.parse(readFileSync(capsFile,'utf8')))){failed=true;console.error(`${name}: the ${b.entry} budget row is ${b.row??'missing'} bytes, above the maintainer cap of ${b.cap} in ${capsFile}. Only the maintainer raises a cap.`);}
  const rows=sizeRows(limits,path=>readFileSync(`${dist}/${path}`),()=>readdirSync(dist)),over=overBudget(rows);total+=rows.length;
  console.log(`${name}\n${sizeTable(rows)}`);
  if(over.length){failed=true;console.error(`${name} is over the gzip budget: ${over.map(row=>`${row.entry} by ${row.gzip-row.limit} bytes`).join(', ')}. Shrink the entry or raise its limit in ${budget}.`);}
}
if(failed)process.exit(1);
console.log(`All ${total} entries are within their gzip budgets.`);
