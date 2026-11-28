const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const engine=require('../installer/engine.cjs');
const {fixture}=require('./engine-fixture.cjs');

test('a write failure during an upgrade says the previous version was removed',async t=>{
  const f=await fixture(t);await engine.install(f.app,f.profile,f.options);
  const cfg=path.join(f.resources,'zennia.cfg'),write=fs.writeFile;
  t.mock.method(fs,'writeFile',async(file,...rest)=>{
    if(String(file).startsWith(cfg+'.zennia-writing-')){const e=new Error('no space left on device');e.code='ENOSPC';throw e;}
    return write.call(fs,file,...rest);
  });
  await assert.rejects(engine.install(f.app,f.profile,f.options),e=>{
    assert.doesNotMatch(e.message,/Changes were rolled back/);
    assert.match(e.message,/previous version was already removed/);
    return true;
  });
});

test('a foreign loader rejected during an upgrade leaves the previous install intact',async t=>{
  const f=await fixture(t);await engine.install(f.app,f.profile,f.options);
  const user=path.join(f.profile,'user.js'),before=await fs.readFile(user,'utf8');
  await fs.writeFile(path.join(f.resources,'defaults','pref','other.js'),'pref("general.config.filename", "other.cfg");\n');
  await assert.rejects(engine.install(f.app,f.profile,f.options),/Another AutoConfig loader/);
  assert.equal(await fs.readFile(user,'utf8'),before);
  for(const file of [engine.receiptFile(f.profile),path.join(f.resources,'zennia.cfg'),path.join(f.resources,'zennia-owner.json')])await fs.access(file);
});

test('upgrade ignores its own AutoConfig loader',async t=>{
  const f=await fixture(t);await engine.install(f.app,f.profile,f.options);
  assert.match((await engine.install(f.app,f.profile,f.options)).message,/Installed/);
});

// Windows paths ignore case. Running the installer from a differently cased path
// (for example a shell started in C:\Users\me\Code instead of ...\code) must still
// match the receipt, keep the imported font, and remove cleanly.
test('a differently cased path on Windows still upgrades and removes the install',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t),source=path.join(f.root,'Font.woff2');
  await fs.copyFile(path.join(__dirname,'../payload/content/geist-400.woff2'),source);
  await engine.install(f.app,f.profile,{...f.options,customFont:source});
  const recase=file=>file.slice(0,3)+file.slice(3).toUpperCase();
  const app=recase(f.app),profile=recase(f.profile);
  assert.match((await engine.install(app,profile,f.options)).message,/Installed/);
  assert.equal((await engine.inspect(f.app,f.profile)).customFont,'Font.woff2');
  await engine.remove(app,profile,f.options);
  await assert.rejects(fs.access(engine.receiptFile(f.profile)));
  assert.equal(await fs.readFile(path.join(f.profile,'user.js'),'utf8').catch(()=>''),'');
});
