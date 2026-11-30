const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {validate,prepare,releaseChanges}=require('../scripts/release.cjs');
const {version}=require('../package.json');

test('release notes use only the matching hand-written changelog section',()=>{
 const changelog = '## Unreleased\r\n\r\n- Future feature\r\n\r\n## v1.2.0\r\n\r\n- New tab setting\r\n\r\n## v1.1.0\r\n\r\n- Earlier fix';
 assert.equal(releaseChanges(changelog,'v1.2.0'),'- New tab setting');
});

test('release notes reject missing, empty, or duplicated changes',()=>{
 assert.throws(()=>releaseChanges('## v1.1.0\n- Earlier fix','v1.2.0'),/Expected one/);
 assert.throws(()=>releaseChanges('## v1.2.0\n\n## v1.1.0\n- Earlier fix','v1.2.0'),/Add release changes/);
 assert.throws(()=>releaseChanges('## v1.2.0\n- A fix\n- A fix','v1.2.0'),/duplicate release changes/);
});
test('release requires an existing matching tag',()=>{
 validate({GITHUB_REF_TYPE:'tag',GITHUB_REF_NAME:`v${version}`});
 assert.throws(()=>validate({GITHUB_REF_TYPE:'branch',GITHUB_REF_NAME:'main'}),/existing version tag/);
 assert.throws(()=>validate({GITHUB_REF_TYPE:'tag',GITHUB_REF_NAME:'v9.9.9'}),/matching package.json/);
});
test('release fails without every distribution and hashes actual file contents',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zennia-release-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const notes=path.join(dir,'notes.md');
 assert.throws(()=>prepare(dir,notes),/Missing release asset/);
 const names=['Windows.exe','macOS-arm64.dmg','macOS-arm64.zip','Linux-x64.AppImage'].map(s=>`Zennia-${version}-${s}`);
 for(const name of names)fs.writeFileSync(path.join(dir,name),'example installer');
 prepare(dir,notes);
 const hash=crypto.createHash('sha256').update('example installer').digest('hex');
 const updateName = `Zennia-${version}-Update.json`;
 const update = fs.readFileSync(path.join(dir, updateName));
 const bundle = JSON.parse(update);
 assert.equal(bundle.version, version);
 assert.equal(Buffer.from(bundle.files['zennia.uc.js'],'base64').toString(), fs.readFileSync(path.join(__dirname,'../payload/zennia.uc.js'),'utf8'));
 const expected = [...names,updateName].sort().map(n=>`${n===updateName ? crypto.createHash('sha256').update(update).digest('hex') : hash}  ${n}\n`).join('');
 assert.equal(fs.readFileSync(path.join(dir,'SHA256SUMS.txt'),'utf8'),expected);
 assert.match(fs.readFileSync(notes,'utf8'),new RegExp(require('../installer/engine.cjs').SUPPORTED.replaceAll('.','\\.')));
});

