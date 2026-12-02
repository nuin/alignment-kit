import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {createSSRApp,h} from 'vue';
import {renderToString as renderVue} from 'vue/server-renderer';
import {GenomeViewer as ReactViewer} from '../src/genome-react';
import {genomeViewer} from '../src/genome-svelte';
import {GenomeViewer as VueViewer} from '../src/genome-vue';
import {MsaGenomeElement} from '../src/genome-element';
import * as core from '../src/genome';
import * as global from '../src/genome-global';
it('imports every genome entry in node without browser globals',()=>{
  expect(typeof HTMLElement).toBe('undefined');expect(typeof customElements).toBe('undefined');
  expect(typeof core.createGenomeViewer).toBe('function');expect(typeof genomeViewer).toBe('function');expect(typeof MsaGenomeElement).toBe('function');
  expect(typeof global.mountGenome).toBe('function');expect(global.MsaGenomeElement).toBe(MsaGenomeElement);
  expect(Object.getOwnPropertyNames(MsaGenomeElement.prototype)).toEqual(expect.arrayContaining(['sources','options','connectedCallback','disconnectedCallback']));
});
it('React and Vue render an empty host on the server',async()=>{
  expect(renderToString(createElement(ReactViewer,{className:'embedded'}))).toContain('embedded');
  expect(await renderVue(createSSRApp(()=>h(VueViewer,{class:'embedded'})))).toBe('<div class="embedded"></div>');
});
