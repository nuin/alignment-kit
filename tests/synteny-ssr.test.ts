import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {createSSRApp,h} from 'vue';
import {renderToString as renderVue} from 'vue/server-renderer';
import {SyntenyViewer as ReactViewer} from '../src/synteny-react';
import {syntenyViewer} from '../src/synteny-svelte';
import {SyntenyViewer as VueViewer} from '../src/synteny-vue';
import {MsaSyntenyElement} from '../src/synteny-element';
import * as core from '../src/synteny';
import * as msa from '../src/synteny-msa';
import * as global from '../src/synteny-global';
it('imports every synteny entry in node without browser globals',()=>{
  expect(typeof HTMLElement).toBe('undefined');expect(typeof customElements).toBe('undefined');
  expect(typeof core.createSyntenyViewer).toBe('function');expect(typeof syntenyViewer).toBe('function');expect(typeof MsaSyntenyElement).toBe('function');expect(typeof msa.openBlock).toBe('function');
  expect(typeof global.mountSynteny).toBe('function');expect(global.MsaSyntenyElement).toBe(MsaSyntenyElement);
  expect(Object.getOwnPropertyNames(MsaSyntenyElement.prototype)).toEqual(expect.arrayContaining(['sources','options','connectedCallback','disconnectedCallback']));
});
it('React and Vue render an empty host on the server',async()=>{
  expect(renderToString(createElement(ReactViewer,{className:'embedded'}))).toContain('embedded');
  expect(await renderVue(createSSRApp(()=>h(VueViewer,{class:'embedded'})))).toBe('<div class="embedded"></div>');
});
