// The optional "hide tooltips" setting: chosen in the installer (or the CLI), stored
// as zennia.tooltips in prefs.js, changed later in Zennia settings and applied by
// features/tooltips/tooltips.js.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const engine=require('../installer/engine.cjs');
const {worker,elevate,winQuote}=require('../installer/elevation.cjs');
const {parse,main}=require('../installer/cli.cjs');
const {fixture}=require('./engine-fixture.cjs');

const prefs=f=>fs.readFile(path.join(f.profile,'prefs.js'),'utf8');
const tooltipLines=text=>text.split('\n').filter(line=>line.includes('"zennia.tooltips"'));

test('install can turn tooltips off and inspect reports it',async t=>{
 const f=await fixture(t);
 assert.equal((await engine.inspect(f.app,f.profile)).tooltips,true,'tooltips are on until something turns them off');
 await engine.install(f.app,f.profile,{...f.options,tooltips:false});
 assert.deepEqual(tooltipLines(await prefs(f)),['user_pref("zennia.tooltips", false);']);
 assert.match(await prefs(f),/user_pref\("unrelated", "keep me"\);/,'other preferences stay');
 assert.equal((await engine.inspect(f.app,f.profile)).tooltips,false);
});

test('a reinstall without a tooltip choice keeps the current one',async t=>{
 const f=await fixture(t);
 await engine.install(f.app,f.profile,{...f.options,tooltips:false});
 await engine.install(f.app,f.profile,f.options);
 assert.deepEqual(tooltipLines(await prefs(f)),['user_pref("zennia.tooltips", false);']);
});

test('install can turn tooltips back on without duplicating the preference',async t=>{
 const f=await fixture(t);
 await engine.install(f.app,f.profile,{...f.options,tooltips:false});
 await engine.install(f.app,f.profile,{...f.options,tooltips:true});
 assert.deepEqual(tooltipLines(await prefs(f)),['user_pref("zennia.tooltips", true);']);
 assert.equal((await engine.inspect(f.app,f.profile)).tooltips,true);
});

test('removing Zennia keeps the tooltip choice for a later reinstall',async t=>{
 const f=await fixture(t);
 await engine.install(f.app,f.profile,{...f.options,tooltips:false});
 await engine.remove(f.app,f.profile,f.options);
 assert.deepEqual(tooltipLines(await prefs(f)),['user_pref("zennia.tooltips", false);']);
});

test('an invalid tooltip choice changes nothing',async t=>{
 const f=await fixture(t);
 const before=await prefs(f);
 await assert.rejects(engine.install(f.app,f.profile,{...f.options,tooltips:'off'}),/tooltips/);
 assert.equal(await prefs(f),before);
 await assert.rejects(fs.access(engine.receiptFile(f.profile)));
});

test('the elevated install carries the tooltip choice after the font arguments',async t=>{
 const root=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'zennia-tooltips-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const calls=[];
 const fake={install:async(...args)=>{calls.push(args);return {message:'ok'};}};
 assert.equal(await worker(['install',root,root,path.join(root,'off.json'),'--tooltips-off'],fake),0);
 assert.equal(await worker(['install',root,root,path.join(root,'geist.json'),'geist','--tooltips-on'],fake),0);
 assert.equal(await worker(['install',root,root,path.join(root,'none.json')],fake),0);
 assert.deepEqual(calls,[[root,root,{tooltips:false}],[root,root,{customFont:'geist',tooltips:true}],[root,root]]);
 await assert.rejects(worker(['remove',root,root,path.join(root,'remove.json'),'--tooltips-off'],fake),/Invalid/);

 const scripts=[];
 const run=async(_file,args)=>{scripts.push(Buffer.from(args.at(-1),'base64').toString('utf16le'));};
 await assert.rejects(elevate('install','app','profile',{appPath:process.cwd(),run,customFont:'geist',tooltips:false}),/did not complete/);
 const sent=/-ArgumentList '((?:[^']|'')*)'/.exec(scripts.at(-1))[1].replace(/''/g,"'");
 assert.ok(sent.endsWith(' '+['geist','--tooltips-off'].map(winQuote).join(' ')),sent);
});

test('the CLI installs with a tooltip choice only when asked',async()=>{
 assert.equal(parse(['install','--hide-tooltips']).tooltips,false);
 assert.equal(parse(['install','--show-tooltips']).tooltips,true);
 assert.equal(parse(['install']).tooltips,undefined);
 assert.throws(()=>parse(['install','--hide-tooltips','--show-tooltips']),/only one/);
 assert.throws(()=>parse(['remove','--hide-tooltips']),/only supported with install/);
 const calls=[];
 const api={install:async(...args)=>{calls.push(args);return {message:'Installed.'};}};
 await main(['install','--installation','app','--profile','profile','--hide-tooltips'],api,()=>{});
 await main(['install','--installation','app','--profile','profile'],api,()=>{});
 assert.deepEqual(calls,[['app','profile',{tooltips:false}],['app','profile']]);
});

// The browser feature, loaded the way zennia.uc.js loads it, against a stand-in window.
function browser(value) {
 const prefs={value};
 const context={Services:{prefs:{getBoolPref:(key,fallback)=>key==='zennia.tooltips'&&prefs.value!==undefined?prefs.value:fallback}}};
 vm.runInNewContext(require('node:fs').readFileSync(require.resolve('../payload/content/features/tooltips/tooltips.js'),'utf8'),context);
 const listeners=new Map();
 const window={
  addEventListener:(type,fn,capture)=>listeners.set(type+capture,fn),
  removeEventListener:(type,fn,capture)=>{if(listeners.get(type+capture)===fn)listeners.delete(type+capture);},
 };
 const feature=context.ZenniaTooltips.install(window);
 // A retargeted event (the built-in default tooltip) reports the root as its target.
 const show=(localName,id='',target={localName,id})=>{
  const event={target,originalTarget:{localName,id},defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
  listeners.get('popupshowingtrue')?.(event);
  return !event.defaultPrevented;
 };
 return {prefs,feature,listeners,show};
}

test('tooltips show by default and when turned on',()=>{
 for(const value of [undefined,true]){
  const b=browser(value);
  assert.equal(b.show('tooltip','tabbrowser-tab-tooltip'),true);
  assert.equal(b.show('tooltip','dynamic-shortcut-tooltip'),true);
 }
});

test('turning tooltips off blocks browser tooltips, and the change applies at once',()=>{
 const b=browser(false);
 for(const id of ['tabbrowser-tab-tooltip','aHTMLTooltip','dynamic-shortcut-tooltip','back-button-tooltip'])
  assert.equal(b.show('tooltip',id),false,id);
 assert.equal(b.show('tooltip','',{localName:'html',id:'main-window'}),false,'the default tooltip for plain tooltiptext is retargeted to the root');
 b.prefs.value=true;
 assert.equal(b.show('tooltip','tabbrowser-tab-tooltip'),true,'the preference is read on every hover');
});

test('hiding tooltips leaves page tooltips, menus and panels alone',()=>{
 const b=browser(false);
 assert.equal(b.show('tooltip','remoteBrowserTooltip'),true,'pages keep their own title text');
 assert.equal(b.show('menupopup','tabContextMenu'),true);
 assert.equal(b.show('panel','downloadsPanel'),true);
});

test('the tooltip feature removes its listener on cleanup',()=>{
 const b=browser(false);
 b.feature.destroy();
 assert.equal(b.listeners.size,0);
});
