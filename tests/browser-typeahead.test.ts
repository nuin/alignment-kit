// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser,type NameHit} from '../src/genome-browser';
import {Panels,toolbar,type NameRow,type ToolbarHooks} from '../src/browser/toolbar';
import {writeNames,type NameRec} from '../src/browser-cli/names-write';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const type=(input:HTMLInputElement,t:string)=>{input.value=t;input.dispatchEvent(new Event('input',{bubbles:true}));};
const row=(name:string,o:Partial<NameRow>={}):NameRow=>({name,type:'gene',contig:'chr1',start:1000,end:2000,track:'t1',label:'Genes',...o});
const tick=(ms=150)=>vi.advanceTimersByTimeAsync(ms);
/** A promise and its resolver. */
const later=<T>()=>{let done!:(v:T)=>void;const p=new Promise<T>(r=>{done=r;});return {p,done};};

describe('locus field typeahead',()=>{
  let rows:NameRow[]=[];
  beforeEach(()=>{vi.useFakeTimers();rows=[row('GENE1'),row('GENE2',{type:'mRNA',start:1234567,end:1234999,track:undefined,label:'other.gff3.gz'}),row('GENE3',{contig:'chrUn_9',missing:true,track:undefined,label:'other.gff3.gz'}),row('GENE4')];});
  afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();document.body.replaceChildren();});
  /** A toolbar on mock hooks. `names:false` leaves `suggest` and `pick` out. */
  function bar(o:{names?:boolean;go?:ToolbarHooks['go']}={}){
    const root=document.createElement('div');root.className='ak-browser';document.body.append(root);
    const go=vi.fn(o.go??(()=>false)),suggest=vi.fn(async(_q:string):Promise<NameRow[]>=>rows) as ReturnType<typeof vi.fn<(q:string)=>Promise<NameRow[]>|undefined>>,pick=vi.fn(async(_h:NameHit)=>true);
    const hk:ToolbarHooks={go,menu:()=>{},zoom:()=>{},panel:()=>{},theme:()=>'auto',...(o.names===false?{}:{suggest,pick})},tb=toolbar(new Panels(root),hk,'auto');root.append(tb.el);
    const input=tb.input,list=()=>root.querySelector<HTMLElement>('[role=listbox]'),opts=()=>[...root.querySelectorAll<HTMLElement>('[role=option]')],note=()=>document.getElementById(input.getAttribute('aria-describedby')!)!;
    const shown=()=>!!list()&&!list()!.hidden;
    /** Types `t` with focus in the field and waits for the list. */
    const find=async(t:string)=>{input.focus();type(input,t);await tick();};
    tb.locus('chr1:1-40,000','40 kb');
    return {root,tb,hk,input,go,suggest,pick,list,opts,note,shown,find};
  }
  it('searches 150 ms after the last input, from 2 characters, and not for a locus',async()=>{
    const {input,suggest,shown,note}=bar();input.focus();
    type(input,'g');await tick(400);expect(suggest).not.toHaveBeenCalled();
    type(input,'ge');await tick(149);expect(suggest).not.toHaveBeenCalled();await tick(1);expect(suggest).toHaveBeenCalledTimes(1);expect(suggest).toHaveBeenCalledWith('ge');expect(shown()).toBe(true);
    // Each key restarts the wait, and the text is trimmed.
    type(input,'gen');await tick(100);type(input,' gene ');await tick(100);expect(suggest).toHaveBeenCalledTimes(1);await tick(50);expect(suggest).toHaveBeenCalledTimes(2);expect(suggest).toHaveBeenLastCalledWith('gene');
    type(input,' g ');await tick(400);expect(suggest).toHaveBeenCalledTimes(2);expect(shown()).toBe(false);
    // The hook answers `undefined` for a locus: no list and no count.
    suggest.mockReturnValueOnce(undefined);type(input,'chr1:100-200');await tick();expect(shown()).toBe(false);expect(note().textContent).toBe('');
  });
  it('searches for the token at the caret and keeps the other tokens when a row is picked',async()=>{
    const {input,suggest,go,pick,opts,find,shown}=bar({go:()=>true});
    input.focus();type(input,'GENE1 BR');await tick(149);expect(suggest).not.toHaveBeenCalled();await tick(1);expect(suggest).toHaveBeenCalledWith('BR');
    // A token under 2 characters runs no search and closes the list.
    suggest.mockClear();type(input,'GENE1 B');await tick(400);expect(suggest).not.toHaveBeenCalled();expect(shown()).toBe(false);
    // The caret inside the first token searches that token.
    type(input,'GE ZZ');input.setSelectionRange(2,2);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();expect(suggest).toHaveBeenLastCalledWith('GE');
    rows=[row('BRCA2'),row('heat shock protein')];await find('GENE1 BR');expect(opts()).toHaveLength(2);
    opts()[0].click();await tick(0);expect(go).toHaveBeenCalledTimes(1);expect(go.mock.calls[0][0]).toBe('GENE1 BRCA2');expect(pick).not.toHaveBeenCalled();
    // A name with a space is quoted next to other tokens.
    await find('GENE1 he');opts()[1].click();await tick(0);expect(go.mock.calls[1][0]).toBe('GENE1 "heat shock protein"');
    // The rest of the text after the caret stays.
    input.focus();type(input,'GE ZZ');input.setSelectionRange(2,2);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();opts()[0].click();await tick(0);expect(go.mock.calls[2][0]).toBe('BRCA2 ZZ');
  });
  it('a lone name with a space goes in bare, and one token with no space still calls pick',async()=>{
    rows=[row('heat shock protein')];
    const {find,opts,go,pick}=bar({go:()=>true});
    await find('he');opts()[0].click();await tick(0);expect(pick).toHaveBeenCalledTimes(1);expect(go).not.toHaveBeenCalled();
    await find('"heat sh"');opts()[0].click();await tick(0);expect(go).toHaveBeenLastCalledWith('heat shock protein',expect.any(Function),expect.anything());
  });
  it('shows up to 10 rows with name, type, locus and track name',async()=>{
    rows=[row('<img src=x onerror=alert(1)>',{type:'<b>t</b>',label:'<i>Genes</i>'}),...rows,...Array.from({length:9},(_,i)=>row('GENEX'+i))];
    const {root,opts,list,find,input}=bar();await find('ge');
    expect(opts()).toHaveLength(10);expect(list()!.id).toMatch(/^ak-names-\d+$/);expect(opts().map(o=>o.id)).toEqual(Array.from({length:10},(_,i)=>`${list()!.id}-${i}`));
    const cells=(i:number)=>[...opts()[i].children].map(x=>x.textContent).filter(Boolean);
    expect(cells(0)).toEqual(['<img src=x onerror=alert(1)>','<b>t</b>','chr1:1,000-2,000','<i>Genes</i>']);expect(root.querySelectorAll('img,b,i')).toHaveLength(0);
    expect(cells(1)).toEqual(['GENE1','gene','chr1:1,000-2,000','Genes']);expect(cells(2)).toEqual(['GENE2','mRNA','chr1:1,234,567-1,234,999','other.gff3.gz']);
    for(const o of opts()){expect(o.classList.contains('ak-item')).toBe(true);expect(o.hasAttribute('tabindex')).toBe(false);}
    expect(list()!.classList.contains('ak-pop')).toBe(true);expect(list()!.parentElement).toBe(input.closest('label')!.parentElement);
  });
  it('a missing hit row has aria-disabled and says "<contig> is not in this assembly"',async()=>{
    const {opts,find,input,pick}=bar();await find('ge');
    expect(opts().map(o=>o.getAttribute('aria-disabled'))).toEqual([null,null,'true',null]);expect([...opts()[2].children].map(x=>x.textContent).filter(Boolean)).toEqual(['GENE3','gene','chrUn_9 is not in this assembly']);
    // The arrows pass it, and a click on it does nothing.
    const act=()=>input.getAttribute('aria-activedescendant');
    key(input,'ArrowDown');key(input,'ArrowDown');expect(act()).toBe(opts()[1].id);key(input,'ArrowDown');expect(act()).toBe(opts()[3].id);key(input,'ArrowUp');expect(act()).toBe(opts()[1].id);
    opts()[2].click();await tick(0);expect(pick).not.toHaveBeenCalled();
  });
  it('the input is a combobox whose attributes follow the list and the arrows',async()=>{
    const {input,list,opts,find,shown}=bar();
    expect(input.getAttribute('role')).toBe('combobox');expect(input.getAttribute('aria-autocomplete')).toBe('list');expect(input.getAttribute('aria-controls')).toBe(list()!.id);expect(document.getElementById(list()!.id)).toBe(list());
    expect(input.getAttribute('aria-expanded')).toBe('false');expect(shown()).toBe(false);expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    await find('ge');expect(input.getAttribute('aria-expanded')).toBe('true');expect(input.hasAttribute('aria-activedescendant')).toBe(false);expect(opts().every(o=>o.getAttribute('aria-selected')==='false')).toBe(true);
    const sel=()=>opts().map(o=>o.getAttribute('aria-selected')==='true');
    expect(key(input,'ArrowDown').defaultPrevented).toBe(true);expect(input.getAttribute('aria-activedescendant')).toBe(opts()[0].id);expect(sel()).toEqual([true,false,false,false]);
    key(input,'ArrowDown');expect(input.getAttribute('aria-activedescendant')).toBe(opts()[1].id);expect(sel()).toEqual([false,true,false,false]);
    key(input,'ArrowUp');key(input,'ArrowUp');expect(input.getAttribute('aria-activedescendant')).toBe(opts()[3].id);key(input,'ArrowDown');expect(input.getAttribute('aria-activedescendant')).toBe(opts()[0].id);
    // With no list the arrows keep their text field action.
    key(input,'Escape');expect(input.getAttribute('aria-expanded')).toBe('false');expect(input.hasAttribute('aria-activedescendant')).toBe(false);expect(key(input,'ArrowDown').defaultPrevented).toBe(false);
    // ArrowUp from no row takes the last one.
    await find('gen');key(input,'ArrowUp');expect(input.getAttribute('aria-activedescendant')).toBe(opts()[3].id);
  });
  it('Enter picks the active row',async()=>{
    const {input,go,pick,find,shown}=bar(),p=later<boolean>();pick.mockReturnValueOnce(p.p);await find('ge');
    key(input,'ArrowDown');key(input,'ArrowDown');key(input,'Enter');expect(pick).toHaveBeenCalledTimes(1);expect(pick.mock.calls[0][0]).toBe(rows[1]);expect(go).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-busy')).toBe('true');expect(input.value).toBe('ge');
    p.done(true);await tick(0);expect(input.hasAttribute('aria-busy')).toBe(false);expect(shown()).toBe(false);expect(input.value).toBe('chr1:1-40,000');expect(document.activeElement).not.toBe(input);expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
  it('a pick that does not move the view shows the error line',async()=>{
    const {input,pick,find,shown,note}=bar();pick.mockResolvedValueOnce(false);await find('ge');key(input,'ArrowDown');key(input,'Enter');await tick(0);
    expect(shown()).toBe(false);expect(input.getAttribute('aria-invalid')).toBe('true');expect(note().textContent).toBe('No contig or feature named GENE1');expect(note().hasAttribute('data-sr')).toBe(false);
    pick.mockRejectedValueOnce(new Error('x'));await find('gen');key(input,'ArrowDown');key(input,'Enter');await tick(0);expect(note().textContent).toBe('No contig or feature named GENE1');
  });
  it('Enter with no active row runs goTo',async()=>{
    const {input,go,pick,find,shown}=bar({go:()=>Promise.resolve(true)});await find('gene1');
    key(input,'Enter');expect(go).toHaveBeenCalledTimes(1);expect(go.mock.calls[0][0]).toBe('gene1');expect(pick).not.toHaveBeenCalled();
    await tick(0);expect(shown()).toBe(false);expect(input.value).toBe('chr1:1-40,000');expect(document.activeElement).not.toBe(input);
  });
  it('Enter before the wait ends runs goTo and starts no search',async()=>{
    const {input,go,suggest,shown}=bar();input.focus();type(input,'ge');await tick(100);key(input,'Enter');await tick(400);
    expect(go).toHaveBeenCalledTimes(1);expect(suggest).not.toHaveBeenCalled();expect(shown()).toBe(false);
  });
  it('the list stays open when goTo finds no exact hit and rows exist',async()=>{
    const {input,go,find,shown,opts}=bar({go:()=>Promise.resolve(false)});await find('ge');
    key(input,'Enter');await tick(0);expect(go).toHaveBeenCalledTimes(1);expect(shown()).toBe(true);expect(opts()).toHaveLength(4);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(input.value).toBe('ge');expect(input.hasAttribute('aria-busy')).toBe(false);
    // The same with an answer in the same tick.
    go.mockReturnValueOnce(false);key(input,'Enter');expect(shown()).toBe(true);expect(input.hasAttribute('aria-invalid')).toBe(false);
    // A message from the hook closes the list and shows.
    go.mockReturnValueOnce(Promise.resolve('Name search unavailable'));key(input,'Enter');await tick(0);expect(shown()).toBe(false);expect(input.getAttribute('aria-invalid')).toBe('true');
  });
  it('rows of an older text neither stay open nor keep their active row',async()=>{
    const {input,go,pick,find,shown,note,suggest}=bar({go:()=>Promise.resolve(false)});await find('ge');key(input,'ArrowDown');suggest.mockReturnValue(undefined);
    // New text clears the active row, so Enter inside the wait goes to the text.
    type(input,'chr1:5-10');expect(input.hasAttribute('aria-activedescendant')).toBe(false);key(input,'Enter');expect(pick).not.toHaveBeenCalled();expect(go).toHaveBeenCalledTimes(1);expect(go.mock.calls[0][0]).toBe('chr1:5-10');
    // The rows answered `ge`, so they close and the error line names the new text.
    await tick(0);expect(shown()).toBe(false);expect(input.getAttribute('aria-invalid')).toBe('true');expect(note().textContent).toBe('No contig or feature named chr1:5-10');
  });
  it('the error line shows when there are no rows',async()=>{
    rows=[];const {input,find,shown,note}=bar({go:()=>Promise.resolve(false)});await find('zz');expect(shown()).toBe(false);
    key(input,'Enter');await tick(0);expect(input.getAttribute('aria-invalid')).toBe('true');expect(note().textContent).toBe('No contig or feature named zz');expect(note().hidden).toBe(false);expect(note().hasAttribute('data-sr')).toBe(false);
    // Typing clears it.
    type(input,'zzz');expect(input.hasAttribute('aria-invalid')).toBe(false);expect(note().textContent).toBe('');
  });
  it('Escape closes the list and does not reach the panel order',async()=>{
    const {root,input,find,shown,opts}=bar(),seen=vi.fn();root.addEventListener('keydown',e=>{if(e.key==='Escape')seen();});await find('ge');
    const e=key(input,'Escape');expect(shown()).toBe(false);expect(opts()).toHaveLength(0);expect(e.defaultPrevented).toBe(true);expect(seen).not.toHaveBeenCalled();expect(input.value).toBe('ge');
    key(input,'Escape');expect(seen).toHaveBeenCalledTimes(1);
  });
  it('Escape drops a search that is still running, with the list open or shut',async()=>{
    const {input,suggest,find,shown,opts}=bar(),p=later<NameRow[]>();await find('ge');expect(shown()).toBe(true);
    suggest.mockReturnValueOnce(p.p);type(input,'gen');await tick();key(input,'Escape');expect(shown()).toBe(false);
    p.done(rows);await tick(0);expect(shown()).toBe(false);expect(opts()).toHaveLength(0);expect(input.getAttribute('aria-expanded')).toBe('false');
    // No list yet: Escape still reaches the panel order, and the answer that comes later stays unseen.
    const q=later<NameRow[]>();suggest.mockReturnValueOnce(q.p);type(input,'genes');await tick();const e=key(input,'Escape');expect(e.defaultPrevented).toBe(false);
    q.done(rows);await tick(0);expect(shown()).toBe(false);
    // A search typed after Escape still opens the list.
    type(input,'gene2');await tick();expect(shown()).toBe(true);
  });
  it('a name list asked for by Enter stays shut once focus has left the field',async()=>{
    const g=later<boolean|string>(),{input,shown,suggest}=bar({go:()=>g.p});input.focus();type(input,'gen');await tick(50);
    const s=later<NameRow[]>();suggest.mockReturnValueOnce(s.p);key(input,'Enter');key(input,'Tab');input.blur();
    g.done(false);await tick(0);s.done(rows);await tick(0);expect(shown()).toBe(false);expect(input.getAttribute('aria-expanded')).toBe('false');expect(input.hasAttribute('aria-busy')).toBe(false);
  });
  it('Tab closes the list',async()=>{
    const {input,find,shown,pick,go}=bar();await find('ge');key(input,'ArrowDown');const e=key(input,'Tab');
    expect(shown()).toBe(false);expect(e.defaultPrevented).toBe(false);expect(pick).not.toHaveBeenCalled();expect(go).not.toHaveBeenCalled();
    // Leaving the field closes it too, and a result that comes later stays shut.
    await find('gen');expect(shown()).toBe(true);input.blur();expect(shown()).toBe(false);
    input.focus();type(input,'gene');input.blur();await tick();expect(shown()).toBe(false);
  });
  it('a click picks a row',async()=>{
    const {input,list,opts,find,pick,go,shown}=bar();await find('ge');
    const down=new MouseEvent('mousedown',{bubbles:true,cancelable:true});opts()[3].dispatchEvent(down);expect(down.defaultPrevented).toBe(true);expect(list()!.hidden).toBe(false);
    opts()[3].firstElementChild!.dispatchEvent(new MouseEvent('click',{bubbles:true}));expect(pick).toHaveBeenCalledTimes(1);expect(pick.mock.calls[0][0]).toBe(rows[3]);expect(go).not.toHaveBeenCalled();
    await tick(0);expect(shown()).toBe(false);expect(input.value).toBe('chr1:1-40,000');
  });
  it('drops a stale result',async()=>{
    const {input,suggest,opts}=bar(),slow=later<NameRow[]>(),fast=later<NameRow[]>();suggest.mockReturnValueOnce(slow.p).mockReturnValueOnce(fast.p);
    input.focus();type(input,'ge');await tick();type(input,'gen');await tick();expect(suggest.mock.calls.map(c=>c[0])).toEqual(['ge','gen']);
    fast.done([row('GENOME')]);await tick(0);expect(opts().map(o=>o.firstElementChild!.textContent)).toEqual(['GENOME']);
    slow.done([row('GEAR'),row('GECKO')]);await tick(0);expect(opts().map(o=>o.firstElementChild!.textContent)).toEqual(['GENOME']);
    // A search that fails closes the list.
    suggest.mockImplementationOnce(()=>Promise.reject(new Error('x')));type(input,'geno');await tick();expect(opts()).toHaveLength(0);
  });
  it('sets aria-busy while goTo runs and drops the result after new typing',async()=>{
    const p=later<boolean|string>(),{input,go,find,note}=bar({go:()=>p.p});rows=[];await find('brca1');
    key(input,'Enter');expect(input.getAttribute('aria-busy')).toBe('true');expect(input.value).toBe('brca1');expect(go).toHaveBeenCalledTimes(1);const live=go.mock.calls[0][1];expect(live()).toBe(true);
    type(input,'brca');expect(input.hasAttribute('aria-busy')).toBe(false);expect(live()).toBe(false);
    p.done(false);await tick(0);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(note().textContent).toBe('');expect(input.value).toBe('brca');expect(document.activeElement).toBe(input);
    // A second Enter passes the first.
    const a=later<boolean|string>(),b=later<boolean|string>();go.mockReturnValueOnce(a.p).mockReturnValueOnce(b.p);key(input,'Enter');key(input,'Enter');
    a.done(true);await tick(0);expect(input.getAttribute('aria-busy')).toBe('true');expect(document.activeElement).toBe(input);b.done(true);await tick(0);expect(input.hasAttribute('aria-busy')).toBe(false);expect(input.value).toBe('chr1:1-40,000');
  });
  it('ignores Enter during IME composition',async()=>{
    const {input,go,pick,find,shown}=bar();await find('ge');key(input,'ArrowDown');
    key(input,'Enter',{isComposing:true});key(input,'Enter',{keyCode:229});expect(go).not.toHaveBeenCalled();expect(pick).not.toHaveBeenCalled();expect(shown()).toBe(true);
    // The other keys wait for the composition too.
    const act=input.getAttribute('aria-activedescendant');key(input,'ArrowDown',{isComposing:true});expect(input.getAttribute('aria-activedescendant')).toBe(act);key(input,'Escape',{isComposing:true});expect(shown()).toBe(true);
    const off=bar({names:false});off.input.value='chr1:5-10';key(off.input,'Enter',{isComposing:true});expect(off.go).not.toHaveBeenCalled();key(off.input,'Enter');expect(off.go).toHaveBeenCalledTimes(1);
  });
  it('Enter inside the 150 ms wait asks the name list once before the error shows',async()=>{
    const {input,go,suggest,opts,note,shown}=bar({go:()=>Promise.resolve(false)});input.focus();type(input,'gen');key(input,'Enter');
    await tick(0);expect(suggest).toHaveBeenCalledTimes(1);expect(shown()).toBe(true);expect(opts()).toHaveLength(4);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(input.hasAttribute('aria-busy')).toBe(false);expect(note().textContent).toBe('4 names found');expect(go).toHaveBeenCalledTimes(1);
    // The 150 ms timer was cancelled by Enter.
    await tick();expect(suggest).toHaveBeenCalledTimes(1);
    // With no rows the error shows.
    rows=[];const b=bar({go:()=>Promise.resolve(false)});b.input.focus();type(b.input,'gez');key(b.input,'Enter');await tick(0);
    expect(b.shown()).toBe(false);expect(b.input.getAttribute('aria-invalid')).toBe('true');expect(b.note().textContent).toBe('No contig or feature named gez');
    // One character and a locus are not searched.
    const c=bar({go:()=>Promise.resolve(false)});c.input.focus();type(c.input,'g');key(c.input,'Enter');await tick(0);expect(c.suggest).not.toHaveBeenCalled();expect(c.note().textContent).toBe('No contig or feature named g');
  });
  it('a failed name search says so, in the list and after Enter',async()=>{
    const {input,suggest,note,shown,find}=bar({go:()=>Promise.resolve(false)});suggest.mockImplementation(()=>Promise.reject(new Error('down')));
    await find('gen');expect(shown()).toBe(false);expect(note().textContent).toBe('Name search unavailable');expect(note().hasAttribute('data-sr')).toBe(false);
    type(input,'gene');expect(note().textContent).toBe('');
    key(input,'Enter');await tick(0);expect(input.getAttribute('aria-invalid')).toBe('true');expect(note().textContent).toBe('Name search unavailable');
  });
  it('announces "<n> names found" in the live line',async()=>{
    const {input,find,note}=bar();expect(note().getAttribute('aria-live')).toBe('polite');expect(note().hidden).toBe(false);expect(note().hasAttribute('data-sr')).toBe(true);await find('ge');
    // The count is rendered for assistive technology and clipped from view.
    expect(note().textContent).toBe('4 names found');expect(note().hidden).toBe(false);expect(note().hasAttribute('data-sr')).toBe(true);
    rows=[];await find('gez');expect(note().textContent).toBe('0 names found');
    rows=[row('GENE1')];await find('gen');expect(note().textContent).toBe('1 name found');
    rows=Array.from({length:30},(_,i)=>row('G'+i));await find('ge');expect(note().textContent).toBe('10 names found');
    // Empty, the line stays rendered and clipped, so the next count is a change to a live region in the tree.
    key(input,'Escape');expect(note().textContent).toBe('');expect(note().hidden).toBe(false);expect(note().hasAttribute('data-sr')).toBe(true);
    const off=bar({names:false});expect(off.note().hidden).toBe(true);
  });
  it('Enter with an open list in a multi-token field keeps the list',async()=>{
    const {input,find,shown,note,suggest}=bar({go:()=>Promise.resolve(false)});
    await find('BRCA1 U6');expect(shown()).toBe(true);key(input,'Enter');await tick(0);
    expect(suggest).toHaveBeenCalledTimes(1);expect(shown()).toBe(true);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(note().textContent).not.toMatch(/No contig/);
  });
  it('a backspace in a 1-token field keeps the old rows until the new ones come',async()=>{
    const {input,find,shown,opts}=bar();await find('gene');expect(shown()).toBe(true);
    type(input,'gen');expect(shown()).toBe(true);expect(opts()).toHaveLength(4);
    // Below 2 characters the list closes, as in 2b.
    type(input,'g');expect(shown()).toBe(false);
  });
  it('the name list closes at once when the reader types in another token',async()=>{
    const {input,find,shown,opts}=bar();await find('BRCA1 U6');expect(shown()).toBe(true);
    input.setSelectionRange(5,5);type(input,'BRCA1x U6');input.setSelectionRange(6,6);input.dispatchEvent(new Event('input',{bubbles:true}));
    expect(shown()).toBe(false);expect(opts()).toHaveLength(0);
  });
  it('a row picked after the caret moved to another token without typing is written into the token the list was asked for',async()=>{
    rows=[row('BRCA2')];
    const {input,go,opts,find,pick}=bar({go:()=>true});await find('BRCA1 U6');expect(opts()).toHaveLength(1);
    // No input event: the list still holds the rows of U6.
    input.setSelectionRange(2,2);opts()[0].click();await tick(0);
    expect(go).toHaveBeenCalledTimes(1);expect(go.mock.calls[0][0]).toBe('BRCA1 BRCA2');expect(pick).not.toHaveBeenCalled();
  });
  it('a U6 row picked with the caret back in BRCA1 and no typing keeps BRCA1',async()=>{
    rows=[row('U6'),row('U6',{contig:'chr2'})];
    const {input,go,opts,find}=bar({go:()=>true});await find('BRCA1 U6');expect(opts()).toHaveLength(2);
    input.setSelectionRange(0,0);opts()[1].click();await tick(0);
    expect(go.mock.calls[0][0]).toBe('BRCA1 U6');expect((go.mock.calls[0][2] as unknown[])[0]).toBeUndefined();expect((go.mock.calls[0][2] as {contig:string}[])[1].contig).toBe('chr2');
    // The keyboard path writes into the same token.
    await find('BRCA1 U6');input.setSelectionRange(0,0);key(input,'ArrowDown');key(input,'Enter');await tick(0);
    expect(go.mock.calls[1][0]).toBe('BRCA1 U6');expect((go.mock.calls[1][2] as unknown[])[0]).toBeUndefined();
  });
  it('a key typed in a token the list was not asked for still closes it',async()=>{
    const {input,find,shown,go}=bar({go:()=>true});await find('BRCA1 U6');input.setSelectionRange(2,2);type(input,'BRCA1x U6');input.setSelectionRange(6,6);input.dispatchEvent(new Event('input',{bubbles:true}));
    expect(shown()).toBe(false);expect(go).not.toHaveBeenCalled();
  });
  it('a pick after typing more in the asked token replaces all of the token',async()=>{
    rows=[row('U6atac')];
    const {input,go,opts,find}=bar({go:()=>true});await find('BRCA1 U6');type(input,'BRCA1 U6a');await tick(0);expect(opts()).toHaveLength(1);
    input.setSelectionRange(1,1);opts()[0].click();await tick(0);expect(go.mock.calls[0][0]).toBe('BRCA1 U6atac');
  });
  it('searches the text of a quoted token and writes the pick over the quotes',async()=>{
    rows=[row('heat shock protein')];
    const {input,go,opts,suggest,shown}=bar({go:()=>true});input.focus();type(input,'"heat shock" BRCA1');input.setSelectionRange(5,5);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();
    expect(suggest).toHaveBeenLastCalledWith('heat shock');expect(shown()).toBe(true);expect(opts()).toHaveLength(1);
    opts()[0].click();await tick(0);expect(go.mock.calls[0][0]).toBe('"heat shock protein" BRCA1');
  });
  it('an empty token between 2 spaces searches nothing, and a pick made with the caret there lands in the token of the list',async()=>{
    rows=[row('BRCA2')];
    const {input,go,opts,suggest,shown,find}=bar({go:()=>true});await find('BRCA1  U6');expect(suggest).toHaveBeenCalledTimes(1);expect(suggest).toHaveBeenLastCalledWith('U6');expect(opts()).toHaveLength(1);
    // The caret moves into the gap with no input event: the rows of U6 are still on screen, and a pick lands in the token they were asked for.
    input.setSelectionRange(6,6);opts()[0].click();await tick(0);expect(go.mock.calls[0][0]).toBe('BRCA1  BRCA2');
    // A key typed in the gap asks for nothing and closes the list.
    await find('BRCA1  U6');suggest.mockClear();input.setSelectionRange(6,6);input.dispatchEvent(new Event('input',{bubbles:true}));await tick(400);
    expect(suggest).not.toHaveBeenCalled();expect(shown()).toBe(false);
  });
  it('a name holding a double quote is refused in a multi-token field',async()=>{
    rows=[row('ab"c')];
    const {input,find,opts,note,go,pick}=bar({go:()=>true});
    await find('BRCA1 ab');expect(opts()).toHaveLength(1);opts()[0].click();await tick(0);
    expect(input.value).toBe('BRCA1 ab');expect(note().textContent).toBe('A name with a double quote opens alone; clear the other names first.');expect(go).not.toHaveBeenCalled();
    // Alone, the name goes in bare.
    await find('ab');opts()[0].click();await tick(0);expect(pick).toHaveBeenCalledTimes(1);
  });
  it('keeps release 1 behavior without names',async()=>{
    const {root,input,go,find,note}=bar({names:false,go:t=>t==='chr1:5-10'});
    expect(root.querySelector('[role=listbox]')).toBeNull();for(const a of ['role','aria-autocomplete','aria-controls','aria-expanded'])expect(input.hasAttribute(a)).toBe(false);
    await find('gene');expect(root.querySelector('[role=listbox]')).toBeNull();expect(note().textContent).toBe('');
    key(input,'Enter');expect(go).toHaveBeenCalledTimes(1);expect(input.getAttribute('aria-invalid')).toBe('true');expect(note().textContent).toBe('No contig or feature named gene');
    type(input,'chr1:5-10');key(input,'Enter');expect(input.hasAttribute('aria-invalid')).toBe(false);expect(input.value).toBe('chr1:1-40,000');
    expect(key(input,'Escape').defaultPrevented).toBe(false);
  });
  it('names() turns the list on and off as the hooks come and go',async()=>{
    const {root,tb,hk,input,find,shown,suggest,pick}=bar(),p=later<boolean>();
    await find('ge');expect(shown()).toBe(true);key(input,'ArrowDown');pick.mockReturnValueOnce(p.p);key(input,'Enter');expect(input.getAttribute('aria-busy')).toBe('true');
    hk.suggest=hk.pick=undefined;tb.names();expect(root.querySelector('[role=listbox]')).toBeNull();expect(document.getElementById(input.getAttribute('aria-describedby')!)!.hidden).toBe(true);expect(input.hasAttribute('role')).toBe(false);expect(input.hasAttribute('aria-expanded')).toBe(false);expect(input.hasAttribute('aria-activedescendant')).toBe(false);expect(input.hasAttribute('aria-busy')).toBe(false);
    p.done(true);await tick(0);expect(input.value).toBe('ge');
    await find('gen');expect(suggest).toHaveBeenCalledTimes(1);tb.names();
    hk.suggest=suggest;hk.pick=pick;tb.names();tb.names();expect(root.querySelectorAll('[role=listbox]')).toHaveLength(1);expect(input.getAttribute('role')).toBe('combobox');await find('gene');expect(shown()).toBe(true);
  });
});

describe('typeahead in the browser',()=>{
  const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder(),H='https://h.test/';
  let files:Record<string,Uint8Array>={},log:string[]=[],made:{b:GenomeBrowser;el:HTMLElement}[]=[];
  const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
  const rec=(name:string,contig='chr1',start=100,end=200,file='genes.gff3.gz',type='gene'):NameRec=>({name,contig,start,end,type,file});
  beforeEach(()=>{
    const n=writeNames([rec('GENE1','chr1',5000,6000),rec('GENE2','chr2',700,900,'other.gff3.gz','mRNA'),rec('GENE3','chrUn_9',1,50,'other.gff3.gz'),rec('YONLY','chrY',3000,3500)]);
    files={'chrom.sizes':te.encode('chr1\t40000\nchr2\t40000\nchrX\t40000\nchrY\t40000\n'),'genes.gff3.gz':raw('genes.gff3.gz'),'genes.gff3.gz.tbi':raw('genes.gff3.gz.tbi'),'names.tsv.bgz':n.data,'names.tsv.bgz.idx':te.encode(n.idx)};log=[];
    vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
      const k=String(url).replace(H,'').replace(/\?.*$/,''),b=files[k];log.push(k);if(b===undefined)return new Response('',{status:404});
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
      const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
      return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
    });
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
    vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
  });
  afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
  const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
  const rest=(ms=260)=>new Promise(r=>setTimeout(r,ms));
  async function mk(config:BrowserConfig={}){
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{chromSizes:H+'chrom.sizes'},names:H+'names.tsv.bgz',tracks:[{url:H+'genes.gff3.gz',id:'g',name:'Genes',visible:false}],...config});made.push({b,el});
    const root=el.querySelector<HTMLElement>('.ak-browser')!,input=root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
    const list=()=>root.querySelector<HTMLElement>('[role=listbox]'),opts=()=>[...root.querySelectorAll<HTMLElement>('[role=option]')],shown=()=>!!list()&&!list()!.hidden;
    return {b,el,root,input,list,opts,shown};
  }
  it('lists index names with the track name or the file name, and picks one',async()=>{
    const {b,root,input,opts,shown}=await mk(),goToHit=vi.spyOn(b,'goToHit');input.focus();type(input,'gene');await until(shown);
    const cells=(i:number)=>[...opts()[i].children].map(x=>x.textContent).filter(Boolean);
    expect(cells(0)).toEqual(['GENE1','gene','chr1:5,000-6,000','Genes']);expect(cells(1)).toEqual(['GENE2','mRNA','chr2:700-900','other.gff3.gz']);expect(cells(2)).toEqual(['GENE3','gene','chrUn_9 is not in this assembly']);expect(opts()[2].getAttribute('aria-disabled')).toBe('true');
    expect(b.getState().tracks[0].visible).toBe(false);opts()[0].click();await until(()=>b.getLocus().start===5000);
    expect(goToHit).toHaveBeenCalledWith(expect.objectContaining({name:'GENE1',contig:'chr1',start:5000,end:6000,track:'g'}));expect(b.getLocus()).toEqual({contig:'chr1',start:5000,end:6000});expect(b.getState().tracks[0].visible).toBe(true);
    await until(()=>input.value==='chr1:5,000-6,000');expect(shown()).toBe(false);expect(root.querySelector('[aria-busy]')).toBeNull();
    // Enter with no active row goes to the exact name; a prefix leaves the list open.
    input.focus();type(input,'yonly');await until(shown);key(input,'Enter');await until(()=>b.getLocus().contig==='chrY');expect(shown()).toBe(false);
    input.focus();type(input,'gen');await until(shown);key(input,'Enter');await rest(60);expect(shown()).toBe(true);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(b.getLocus().contig).toBe('chrY');
  });
  it('does not search for a locus',async()=>{
    const {input,shown}=await mk(),asked=()=>log.filter(k=>k.startsWith('names.tsv.bgz')).length;input.focus();
    type(input,'chr1:100-200');await rest();type(input,'chr2');await rest();expect(asked()).toBe(0);expect(shown()).toBe(false);
    type(input,'ge');await until(shown);expect(asked()).toBeGreaterThan(0);
  });
  it('Escape closes the list and leaves an open track menu open',async()=>{
    const {root,input,shown}=await mk({tracks:[{url:H+'genes.gff3.gz',id:'g',name:'Genes'}]}),menu=()=>root.querySelector('[role=dialog][aria-label="Genes track menu"]');
    root.querySelector<HTMLElement>('.ak-track .ak-more')!.click();await panelLoaded();await frame();expect(menu()).not.toBeNull();
    input.focus();type(input,'ge');await until(shown);expect(menu()).not.toBeNull();
    key(input,'Escape');expect(shown()).toBe(false);expect(menu()).not.toBeNull();key(input,'Escape');expect(menu()).toBeNull();
  });
  it('has no list without names, and gains one when a names pair is added',async()=>{
    const {b,root,input,shown}=await mk({names:undefined});expect(root.querySelector('[role=listbox]')).toBeNull();expect(input.hasAttribute('role')).toBe(false);
    input.focus();type(input,'ge');await rest();expect(root.querySelector('[role=listbox]')).toBeNull();expect(log.filter(k=>k.startsWith('names')).length).toBe(0);
    input.value='chr2:5-900';key(input,'Enter');expect(b.getLocus()).toEqual({contig:'chr2',start:5,end:900});
    const f=(n:string)=>new File([files[n] as BlobPart],n),e=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{files:[f('names.tsv.bgz'),f('names.tsv.bgz.idx')],types:['Files']}});root.dispatchEvent(e);
    await until(()=>input.getAttribute('role')==='combobox');input.focus();type(input,'ge');await until(shown);
  });
  describe('a picked copy of a repeated name',()=>{
    beforeEach(()=>{
      const n=writeNames([rec('BRCA1','chr1',100,200),rec('BRCA2','chrX',100,200),rec('U6','chr1',1000,1100),rec('U6','chr2',2000,2100),rec('U6atac','chr3',3000,3100)]);
      files['chrom.sizes']=te.encode('chr1\t40000\nchr2\t40000\nchr3\t40000\nchrX\t40000\n');files['names.tsv.bgz']=n.data;files['names.tsv.bgz.idx']=te.encode(n.idx);
    });
    const pickChr2=async(m:Awaited<ReturnType<typeof mk>>,t:string)=>{m.input.focus();type(m.input,t);await until(()=>m.opts().length>=2);m.opts().find(o=>o.textContent!.includes('chr2:'))!.click();};
    const contigs=(b:GenomeBrowser)=>b.getLoci().map(l=>l.contig);
    it('a pick in a multi-token field opens the picked copy of a repeated name',async()=>{
      const m=await mk();await pickChr2(m,'BRCA1 U6');await until(()=>contigs(m.b).length===2);expect(contigs(m.b)).toEqual(['chr1','chr2']);
    });
    it('a pick keeps its copy when another token is edited',async()=>{
      const m=await mk();await pickChr2(m,'zzz U6');await until(()=>m.input.getAttribute('aria-invalid')==='true');expect(contigs(m.b)).toEqual(['chr1']);
      type(m.input,'BRCA2 U6');key(m.input,'Enter');await until(()=>contigs(m.b).length===2);expect(contigs(m.b)).toEqual(['chrX','chr2']);
    });
    it('a token whose text changes no longer uses its pick',async()=>{
      const m=await mk();await pickChr2(m,'zzz U6');await until(()=>m.input.getAttribute('aria-invalid')==='true');
      type(m.input,'BRCA1 U6atac');key(m.input,'Enter');await until(()=>contigs(m.b).length===2);expect(contigs(m.b)).toEqual(['chr1','chr3']);
    });
  });
});
