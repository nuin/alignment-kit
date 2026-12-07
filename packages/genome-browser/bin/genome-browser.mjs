#!/usr/bin/env node
// genome-browser prep|check|import: command line tools for @nuin/genome-browser.
import {realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {run} from '../dist/cli.js';
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
  process.stdout.on('error',e=>{if(e.code!=='EPIPE')throw e;});
  run(process.argv.slice(2),{out:s=>process.stdout.write(s),err:s=>process.stderr.write(s),cwd:process.cwd()}).then(c=>{process.exitCode=c;});
}
