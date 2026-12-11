const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const engine=require('../installer/engine.cjs');
const {fixture}=require('./engine-fixture.cjs');
test('a local browser font is owned, preserved on reinstall, and cleared on request',async t=>{
 const f=await fixture(t),source=path.join(f.root,'My User Font.woff2');
 const {FACE,STYLES}=require('../installer/custom-font.cjs');
 const installed=relative=>path.join(f.profile,'chrome','zennia',relative);
 await fs.copyFile(path.join(__dirname,'../payload/content/geist-400.woff2'),source);
 await engine.install(f.app,f.profile,{...f.options,customFont:source});
 const bytes=await fs.readFile(installed(FACE));
 assert.deepEqual(bytes,await fs.readFile(source));
 assert.match(await fs.readFile(installed(STYLES),'utf8'),/format\("woff2"\)/);
 assert.equal((await engine.inspect(f.app,f.profile)).customFont,'My User Font.woff2');
 await fs.writeFile(source,'bad font');
 await assert.rejects(engine.install(f.app,f.profile,{...f.options,customFont:source}),/not a valid/);
 assert.deepEqual(await fs.readFile(installed(FACE)),bytes);
 await engine.install(f.app,f.profile,f.options);
 assert.deepEqual(await fs.readFile(installed(FACE)),bytes);
 await engine.install(f.app,f.profile,{...f.options,customFont:null});
 await assert.rejects(fs.access(installed(FACE)),{code:'ENOENT'});
 await assert.rejects(fs.access(installed(STYLES)),{code:'ENOENT'});
 assert.equal((await engine.inspect(f.app,f.profile)).customFont,undefined);
 assert.equal(await fs.readFile(source,'utf8'),'bad font');
});
test('browser font presets use bundled Geist or preserve the imported SF Pro file',async t=>{
 const f=await fixture(t);
 const {FACE,STYLES}=require('../installer/custom-font.cjs');
 const installed=relative=>path.join(f.profile,'chrome','zennia',relative);
 const source=path.join(f.root,'Example.woff2');
 const bundled=path.join(__dirname,'../payload/content/geist-400.woff2');
 await fs.copyFile(bundled,source);
 await assert.rejects(engine.install(f.app,f.profile,{...f.options,fontPreset:'sf-pro'}),/Choose a font file/);
 await engine.install(f.app,f.profile,{...f.options,customFont:'geist'});
 const css=await fs.readFile(installed(STYLES),'utf8');
 for(const weight of [400,500,600])assert.ok(css.includes(`url("../geist-${weight}.woff2")`));
 assert.equal((await engine.inspect(f.app,f.profile)).fontPreset,'geist');
 await assert.rejects(fs.access(installed(FACE)),{code:'ENOENT'});
 await engine.install(f.app,f.profile,f.options);
 assert.equal(await fs.readFile(installed(STYLES),'utf8'),css);
 await engine.install(f.app,f.profile,{...f.options,customFont:source,fontPreset:'sf-pro'});
 await engine.install(f.app,f.profile,f.options);
 const info=await engine.inspect(f.app,f.profile);
 assert.equal(info.fontPreset,'sf-pro');
 assert.equal(info.customFont,'Example.woff2');
 assert.deepEqual(await fs.readFile(installed(FACE)),await fs.readFile(source));
 await engine.install(f.app,f.profile,{...f.options,customFont:null});
 assert.equal((await engine.inspect(f.app,f.profile)).fontPreset,undefined);
 await assert.rejects(fs.access(installed(FACE)),{code:'ENOENT'});
});
// A minimal OpenType file that passes the importer's checks: the OTTO signature and one table inside it.
function otf(tag){
 const bytes=Buffer.alloc(64);bytes.write('OTTO',0,'latin1');bytes.writeUInt16BE(1,4);
 bytes.write('CFF ',12,'latin1');bytes.writeUInt32BE(28,20);bytes.writeUInt32BE(4,24);bytes.write(tag,40,'latin1');
 return bytes;
}
const template=require('node:fs').readFileSync(path.join(__dirname,'../payload/content/shared/custom-font.css'),'utf8');
test('the SF Pro family imports every Text and Display face at its matching weight',async t=>{
 const f=await fixture(t);
 const {FAMILY,STYLES,stylesheet,readFamily}=require('../installer/custom-font.cjs');
 const installed=relative=>path.join(f.profile,'chrome','zennia',relative);
 const folder=path.join(f.root,'San-Francisco-Pro-Fonts-master');
 await fs.mkdir(folder);
 const files=['SF-Pro-Text-Regular.otf','SF-Pro-Text-Medium.otf','SF-Pro-Text-Semibold.otf','SF-Pro-Text-Bold.otf','SF-Pro-Text-RegularItalic.otf','SF-Pro-Display-Regular.otf','SF-Pro-Display-Bold.otf'];
 for(const file of files)await fs.writeFile(path.join(folder,file),otf(file));
 await fs.writeFile(path.join(folder,'README.md'),'not a font');
 await fs.writeFile(path.join(folder,'SF-Pro-Rounded-Regular.otf'),otf('rounded'));
 await engine.install(f.app,f.profile,{...f.options,customFont:folder,fontPreset:'sf-pro-family'});
 for(const file of files)assert.deepEqual(await fs.readFile(installed(path.join(FAMILY,file))),otf(file));
 await assert.rejects(fs.access(installed(path.join(FAMILY,'SF-Pro-Rounded-Regular.otf'))),{code:'ENOENT'});
 const css=await fs.readFile(installed(STYLES),'utf8');
 const offMac=stylesheet(await readFamily(folder),'win32').toString();
 // The file each @font-face uses for a family, weight and style, off macOS.
 const face=(family,weight,style='normal')=>{
  const rule=`@font-face { font-family: "${family}"; src: url("sf-pro/`;
  const tail=`") format("opentype"); font-weight: ${weight}; font-style: ${style}; }`;
  return offMac.split('\n').map(line=>line.trim()).find(line=>line.startsWith(rule)&&line.endsWith(tail))?.slice(rule.length,-tail.length);
 };
 // Each CSS weight uses its matching SF Pro cut on every platform.
 assert.equal(face('Zennia Custom',400),'SF-Pro-Text-Regular.otf');
 assert.equal(face('Zennia Custom',500),'SF-Pro-Text-Medium.otf');
 assert.equal(face('Zennia Custom',700),'SF-Pro-Text-Bold.otf');
 assert.equal(face('Zennia Custom',400,'italic'),'SF-Pro-Text-RegularItalic.otf');
 assert.equal(face('Zennia Custom Display',400),'SF-Pro-Display-Regular.otf');
 assert.equal(face('Zennia Custom Display',700),'SF-Pro-Display-Bold.otf');
 assert.match(template,/:is\(h1, h2\) \{\s*font-family: "Zennia Custom Display"/);
 const info=await engine.inspect(f.app,f.profile);
 assert.deepEqual([info.fontPreset,info.customFont],['sf-pro-family','San-Francisco-Pro-Fonts-master']);
 // A plain reinstall keeps the imported family; choosing the default removes it.
 await engine.install(f.app,f.profile,f.options);
 assert.equal(await fs.readFile(installed(STYLES),'utf8'),css);
 assert.equal((await engine.inspect(f.app,f.profile)).fontPreset,'sf-pro-family');
 await engine.install(f.app,f.profile,{...f.options,customFont:null});
 await assert.rejects(fs.access(installed(path.join(FAMILY,files[0]))),{code:'ENOENT'});
 // On macOS each weight uses its own cut.
 const mac=require('../installer/custom-font.cjs').stylesheet(await require('../installer/custom-font.cjs').readFamily(folder),'darwin').toString();
 assert.match(mac,/sf-pro\/SF-Pro-Text-Regular\.otf"\) format\("opentype"\); font-weight: 400; font-style: normal;/);
 // A folder without SF Pro Text Regular is refused before anything changes.
 await fs.rm(path.join(folder,'SF-Pro-Text-Regular.otf'));
 await assert.rejects(engine.install(f.app,f.profile,{...f.options,customFont:folder,fontPreset:'sf-pro-family'}),/SF-Pro-Text-Regular\.otf/);
 await assert.rejects(engine.install(f.app,f.profile,{...f.options,fontPreset:'sf-pro-family'}),/Choose the folder/);
});
test('a reinstall stops before removing the old theme when its imported font is missing',async t=>{
 const {FAMILY,FACE,STYLES}=require('../installer/custom-font.cjs');
 const f=await fixture(t);
 const installed=relative=>path.join(f.profile,'chrome','zennia',relative);
 const folder=path.join(f.root,'SF Pro');
 await fs.mkdir(folder);
 await fs.writeFile(path.join(folder,'SF-Pro-Text-Regular.otf'),otf('regular'));
 await engine.install(f.app,f.profile,{...f.options,customFont:folder,fontPreset:'sf-pro-family'});
 await fs.rm(installed(FAMILY),{recursive:true});
 await assert.rejects(engine.install(f.app,f.profile,f.options),/Choose the font again/);
 assert.equal((await engine.inspect(f.app,f.profile)).fontPreset,'sf-pro-family');
 assert.ok(await fs.stat(installed(STYLES)));
 const g=await fixture(t),source=path.join(g.root,'Example.woff2');
 await fs.copyFile(path.join(__dirname,'../payload/content/geist-400.woff2'),source);
 await engine.install(g.app,g.profile,{...g.options,customFont:source});
 await fs.rm(path.join(g.profile,'chrome','zennia',FACE));
 await assert.rejects(engine.install(g.app,g.profile,g.options),/Choose the font again/);
 assert.equal((await engine.inspect(g.app,g.profile)).customFont,'Example.woff2');
 assert.ok(await fs.stat(path.join(g.profile,'chrome','zennia',STYLES)));
});
test('the custom font sheet skips content-process about pages and the hidden extension page',async()=>{
 const css=template;
 // Each regexp("...") in the sheet, with CSS string escapes undone (a doubled backslash becomes one).
 const regexps=[...css.matchAll(/regexp\("((?:[^"\\]|\\.)*)"\)/g)].map(m=>new RegExp(m[1].replace(/\\(.)/g,'$1')));
 const [chrome,pdfjs,about,devtoolsPages]=regexps; // in sheet order: chrome://, pdf.js, about:, developer tools
 for(const url of ['about:cache','about:cache-entry?x','about:webrtc','about:newtab','about:home','about:privatebrowsing','about:welcome','about:neterror?e=x','about:certerror','about:reader?url=x','about:blank'])assert.equal(about.test(url),false,url);
 for(const url of ['about:preferences','about:config','about:addons','about:downloads'])assert.equal(about.test(url),true,url);
 assert.equal(chrome.test('chrome://extensions/content/dummy.xhtml'),false);
 // A web page's date picker keeps Firefox's message-box font.
 assert.equal(chrome.test('chrome://global/content/datetimepicker.xhtml'),false);
 // So does a web page's alert(), confirm() or prompt() dialog.
 assert.equal(chrome.test('chrome://global/content/commonDialog.xhtml'),false);
 assert.equal(chrome.test('chrome://browser/content/browser.xhtml'),true);
 assert.equal(chrome.test('chrome://zennia/content/home.xhtml'),true);
 // Developer tools only get the font on their root, so their code keeps its monospace face.
 assert.equal(chrome.test('chrome://devtools/content/webconsole/index.html'),false);
 assert.equal(about.test('about:devtools-toolbox'),false);
 const devtools=css.slice(css.lastIndexOf('@-moz-document'));
 assert.equal(devtoolsPages.test('chrome://devtools/content/webconsole/index.html'),true);
 assert.equal(devtoolsPages.test('resource://devtools/client/shared/components/App.html'),true);
 // SVG icons are image documents, which may not load fonts: matching them only logs blocked font loads.
 for(const url of ['chrome://browser/skin/zen-icons/fullscreen.svg','chrome://zennia/content/spaces.svg?x=1','chrome://global/skin/icons/search-glass.svg#a'])assert.equal(chrome.test(url),false,url);
 assert.equal(pdfjs.test('resource://pdf.js/web/images/toolbarButton-print.svg'),false);
 assert.equal(pdfjs.test('resource://pdf.js/web/viewer.html'),true);
 assert.equal(devtoolsPages.test('chrome://devtools/skin/images/close.svg'),false);
 assert.equal(chrome.test('chrome://browser/content/svg-viewer.xhtml'),true);
 assert.match(devtools,/:root \{\s*font-family: "Zennia Custom"/);
 assert.doesNotMatch(devtools,/:not\(\.titlebar/);
 assert.match(devtools,/:is\(button, select\):not\(\.devtools-monospace\) \{\s*font-family: inherit !important/);
 // Code, page-set monospace text and web page select dropdowns sit outside the font rule's scope.
 const limit=css.match(/@scope \(:root:not\(\[zen-little-window\]\)\) to \(([^{]*)\) \{/)[1].split(',').map(s=>s.trim());
 for(const tag of ['code','pre','kbd','samp','tt','.CodeMirror','.cm-editor','.monospace','[zennia-page-popup]','[zennia-own-font]','.ccgcLogEntryPath','#log-modules','td.integer'])assert.ok(limit.includes(tag),tag);
});
test('the runtime assembly gives the template absolute font urls and no placeholder',async t=>{
 const {stylesheet,readFamily}=require('../installer/custom-font.cjs');
 const f=await fixture(t);
 const folder=path.join(f.root,'SF Pro');
 await fs.mkdir(folder);
 for(const file of ['SF-Pro-Text-Regular.otf','SF-Pro-Display-Bold.otf'])await fs.writeFile(path.join(folder,file),otf(file));
 const base='chrome://zennia/content/custom-font/style.css';
 // Same logic as the custom font block in payload/zennia.uc.js.
 const assemble=sheet=>{
  const faces=(sheet.match(/@font-face\s*\{[^}]*\}/g)||[]).map(rule=>rule.replace(/url\("([^"]*)"\)/g,(_,rel)=>`url("${new URL(rel,base).href}")`)).join('\n  ');
  return faces?template.replaceAll('/* zennia:faces */',faces):null;
 };
 const sf=assemble(stylesheet(await readFamily(folder),'win32').toString());
 assert.ok(sf.includes('url("chrome://zennia/content/custom-font/sf-pro/SF-Pro-Text-Regular.otf")'));
 assert.ok(sf.includes('url("chrome://zennia/content/custom-font/sf-pro/SF-Pro-Display-Bold.otf")'));
 assert.doesNotMatch(sf,/zennia:faces/);
 const geist=assemble(stylesheet({preset:'geist'},'win32').toString());
 assert.ok(geist.includes('url("chrome://zennia/content/geist-400.woff2")'));
 assert.doesNotMatch(geist,/zennia:faces/);
 assert.equal(geist.split('src: url(').length-1,6); // three weights in each of the two blocks
 // An old-format sheet still carries its faces; one without any registers nothing.
 assert.ok(assemble('@-moz-document url("x") {\n  @font-face { font-family: "Zennia Custom"; src: url("face") format("woff2"); }\n}').includes('chrome://zennia/content/custom-font/face'));
 assert.equal(assemble('/* no faces */'),null);
});
