// Zennia themes the browser, never web pages. Some things that look like part of a page are
// elements in the browser window: the <browser> that shows the page (whose color-scheme decides
// a site's prefers-color-scheme), and popups the browser draws for a page (select dropdowns,
// form autocomplete, the date picker, form-validation bubbles). A catch-all selector over the
// browser window (`*`, every `menupopup`, every `panel`, every `browser`) reaches them and
// restyles the page. These tests keep every such selector out of the payload.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const PAYLOAD=path.join(__dirname,'..','payload');
const cssFiles=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
 const full=path.join(dir,entry.name);
 return entry.isDirectory()?cssFiles(full):entry.name.endsWith('.css')?[full]:[];
});

// Every style rule as {file, selector, body}. A nested rule's selector is checked on its own and
// its parent's separately. Declarations inside a conditional block nested in a style rule
// (`* { @media (...) { color-scheme: dark } }`) count as the enclosing rule's.
function rules(file){
 const text=fs.readFileSync(file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 const out=[];const stack=[];let start=0;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'||ch==="'"){i=text.indexOf(ch,i+1);continue;}
  if(ch==='{'){stack.push({prelude:text.slice(start,i).trim(),open:i});start=i+1;}
  else if(ch===';'){start=i+1;}
  else if(ch==='}'){
   const block=stack.pop();start=i+1;
   if(!block)continue;
   const owner=block.prelude.startsWith('@')?[...stack].reverse().find(b=>!b.prelude.startsWith('@')):block;
   if(owner)out.push({file:path.relative(PAYLOAD,file),selector:owner.prelude,body:text.slice(block.open+1,i)});
  }
 }
 return out;
}
const all=cssFiles(PAYLOAD).flatMap(rules);
// The shadow-root sheet is only ever attached to popups Zennia marked itself (create-menu.js).
const browserWindowRules=all.filter(rule=>!rule.file.endsWith('menu-popup.css'));
const ownDeclarations=body=>body.replace(/\{[^{}]*\}/g,'');

// Walk a selector, calling visit(char, index) for each character outside (...), [...] and quoted strings.
const atTopLevel=(selector,visit)=>{let depth=0,quote=null;
 for(let i=0;i<selector.length;i++){const c=selector[i];
  if(quote){if(c==='\\')i++;else if(c===quote)quote=null;}
  else if(c==='"'||c==="'")quote=c;
  else if(c==='('||c==='[')depth++;
  else if(c===')'||c===']')depth--;
  else if(!depth)visit(c,i);}};
// Split a selector list at its own commas, and keep only the text outside brackets and strings.
const topLevelParts=selector=>{const parts=[];let start=0;
 atTopLevel(selector,(c,i)=>{if(c===','){parts.push(selector.slice(start,i));start=i+1;}});
 return [...parts,selector.slice(start)];};
const outsideBrackets=text=>{let out='';atTopLevel(text,c=>{out+=c;});return out;};
// A `*` is a catch-all unless an id or class before it, in the selector itself rather than inside
// :not(), :is() or an attribute value, confines it to one element's children
// (`#zen-site-data-addons > *`). The browser window's root is no confinement: a class or id on it
// still reaches every element.
const catchAll=part=>{const star=part.search(/(^|[\s(>+~])\*(?![\w-])/);
 if(star<0)return false;
 const scope=outsideBrackets(part.slice(0,star)).split(/[\s>+~]+/)
  .filter(compound=>!/:root|#main-window(?![\w-])|^html(?![\w-])/.test(compound)).join(' ');
 return !/[#.][\w-]/.test(scope);};

test('the catch-all check sees through pseudo-classes and attribute values',()=>{
 for(const selector of [':root[data-zennia] *',':root[data-zennia]:not(.exempt) *',':root[data-zennia]:not(#x) *',
  ':root[data-zennia]:not(:is(.exempt)) *',':root[data-zennia]:is(.a, :root) *',':root[data-x=".a"] *',
  ':root[data-zennia].exempt *','#main-window *',':root#main-window.a > *','.exempt:root[data-zennia] *',
  '[data-x="]"], :root *',':root[data-x="a,b"].c, :root *'])
  assert.equal(topLevelParts(selector).some(catchAll),true,selector);
 for(const selector of [':root[data-zennia] #zen-site-data-addons :is(#a, .b) > *','.zennia-row > *',':root[data-zennia] tab'])
  assert.equal(topLevelParts(selector).some(catchAll),false,selector);
});

test('no rule sets color-scheme or colors on every element',()=>{
 const offenders=browserWindowRules.filter(rule=>topLevelParts(rule.selector).some(catchAll)&&
  /(^|[;\s])(color-scheme|color|background(-color)?)\s*:/.test(ownDeclarations(rule.body)));
 assert.deepEqual(offenders.map(r=>`${r.file}: ${r.selector}`),[],
  'A `*` color-scheme or color rule reaches the <browser> element and page popups, so Zennia dark mode would force every website dark.');
});

test('no rule restyles the <browser> elements that show web pages',()=>{
 const offenders=browserWindowRules.filter(rule=>/(^|[\s,(>+~])browser(?![\w-])/.test(rule.selector));
 assert.deepEqual(offenders.map(r=>`${r.file}: ${r.selector}`),[],
  "The page's color scheme and layout come from this element. Style Zennia's own containers instead.");
});

test('popups are themed only after Zennia marks them [zennia-menu]',()=>{
 const offenders=browserWindowRules.filter(rule=>{
  // `:is(panel, menupopup)[zennia-menu]` is opted in; drop such groups before checking.
  const selector=rule.selector.replace(/:is\([^()]*\)\[zennia-menu\]/g,'');
  // A popup element type, not part of a class, id or custom property name, without the opt-in.
  return [...selector.matchAll(/(?<![\w#.="'-])(menupopup|panel)(?![\w-])(\S*)/g)]
   .some(match=>!/^(\[zennia-menu\]|#)/.test(match[2]));
 });
 assert.deepEqual(offenders.map(r=>`${r.file}: ${r.selector}`),[],
  'Generic menupopup/panel selectors also match popups the browser draws for web pages. Use [zennia-menu] or a specific browser popup id.');
});

const ZenniaMenus=(()=>{
 const context={};
 vm.runInNewContext(fs.readFileSync(path.join(PAYLOAD,'content/features/menus/create-menu.js'),'utf8')+';this.ZenniaMenus=ZenniaMenus;',context);
 return context.ZenniaMenus;
})();

test('no rule styles a page popup directly',()=>{
 const offenders=browserWindowRules.filter(rule=>{
  if(/#aHTMLTooltip\[contenttooltip\]/.test(rule.selector))return true;
  if([...ZenniaMenus.PAGE_POPUPS,'ContentSelectDropdown'].some(id=>new RegExp(`#${id}(?![\\w-])`).test(rule.selector)))return true;
  // [zennia-page-popup] marks page popups only so Zennia's font can stay out of them.
  return /\[zennia-page-popup\]/.test(rule.selector.replace(/:not\([^()]*\[zennia-page-popup\][^()]*\)/g,''))&&
   ownDeclarations(rule.body).split(';').map(d=>d.trim()).filter(Boolean).some(d=>!/^font(-size|-synthesis)?\s*:/.test(d));
 });
 assert.deepEqual(offenders.map(r=>`${r.file}: ${r.selector}`),[],
  "Page popups keep the page's styling. Change ZenniaMenus.belongsToPage() instead of styling them.");
});

test('the popup marker never marks a popup the browser draws for a web page',()=>{
 const popup=(id,{colorScheme='',inSelect=false,contenttooltip=false}={})=>({id,style:{colorScheme},
  hasAttribute:name=>name==='contenttooltip'&&contenttooltip,
  closest:sel=>inSelect&&sel==='#ContentSelectDropdown'?{}:null});
 for(const id of ['ContentSelectDropdownPopup','PopupAutoComplete','DateTimePickerPanel','invalid-form-popup',
  'clipboardReadPasteMenuPopup','remoteBrowserTooltip'])
  assert.equal(ZenniaMenus.belongsToPage(popup(id)),true,id);
 assert.equal(ZenniaMenus.belongsToPage(popup('aHTMLTooltip',{contenttooltip:true})),true,'page title tooltip');
 assert.equal(ZenniaMenus.belongsToPage(popup('aHTMLTooltip')),false,'browser tooltip');
 assert.equal(ZenniaMenus.belongsToPage(popup('',{inSelect:true})),true,'anything inside a page select');
 assert.equal(ZenniaMenus.belongsToPage(popup('some-future-page-popup',{colorScheme:'dark'})),true,
  'Firefox copies the page color scheme onto page popups inline');
 for(const id of ['tabContextMenu','toolbar-context-menu','contentAreaContextMenu','appMenu-popup'])
  assert.equal(ZenniaMenus.belongsToPage(popup(id)),false,id);
});
