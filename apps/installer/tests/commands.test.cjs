const {test}=require('node:test');
const assert=require('node:assert/strict');
const commands=import('../payload/content/commands.sys.mjs');

test('command prefixes and aliases match without swallowing ordinary searches',async()=>{
  const {matchActions}=await commands;
  assert.equal(matchActions('  OPEN   ARCHIVE ')[0].id,'archive');
  assert.equal(matchActions('down')[0].id,'downloads');
  assert.equal(matchActions('split view')[0].id,'split');
  assert.equal(matchActions('horizontal split')[0].id,'split-horizontal');
  assert.equal(matchActions('unsplit')[0].id,'unsplit');
  assert.equal(matchActions('debug')[0].id,'debug');
  assert.equal(matchActions('mock data')[0].id,'debug');
  assert.equal(matchActions('reset debug data')[0].id,'debug-reset');
  for(const query of ['', 'a', 'archive.org', 'https://downloads.com', 'downloads for windows', '? archive', 'split screen tutorial', 'debugging javascript', 'https://debug.example']){
    assert.deepEqual(matchActions(query),[],query);
  }
});

test('displayed command names match and explicit debug commands retain their intent',async()=>{
  const {ACTIONS,matchActions}=await commands;
  for(const action of ACTIONS)assert.ok(matchActions(action.title).some(match=>match.id===action.id),action.title);
  assert.equal(matchActions('  ENABLE   DEBUG MODE ')[0].id,'debug-enable');
  assert.equal(matchActions('disable debug mode')[0].id,'debug-disable');
  assert.equal(matchActions('split view top to bottom')[0].id,'split-horizontal');
  assert.deepEqual(matchActions('disable debug mode tutorial'),[]);
});

test('easel commands match their aliases and keep ordinary easel searches native',async()=>{
  const fs=require('node:fs');
  const {ACTIONS,matchActions}=await commands;
  assert.equal(matchActions('capture to easel')[0].id,'easel-capture');
  assert.equal(matchActions('capture to')[0].id,'easel-capture');
  // Arc lists Capture… first for "capture"; "cap" and "capital" stay ordinary searches.
  assert.equal(matchActions('capture')[0].id,'easel-capture');
  assert.equal(matchActions('capt')[0].id,'easel-capture');
  for(const query of ['cap', 'capital']){
    assert.ok(!matchActions(query).some(action=>action.id.startsWith('easel-capture')),query);
  }
  assert.equal(matchActions('capture full page')[0].id,'easel-capture-full');
  assert.equal(matchActions('new easel')[0].id,'easel-new');
  assert.equal(matchActions('create easel')[0].id,'easel-new');
  assert.equal(matchActions('open easels')[0].id,'easels');
  assert.equal(matchActions('view easels')[0].id,'easels');
  // As in Arc, "easel" lists View Easels… and New Easel.
  assert.deepEqual(matchActions('easel').map(action=>action.id),['easels','easel-new']);
  // The Library has no export card, so exporting is a command of its own.
  assert.equal(matchActions('export easels')[0].id,'easels-export');
  for(const query of ['easel painting','easel app tutorial','capture screen']){
    assert.deepEqual(matchActions(query),[],query);
  }
  for(const action of ACTIONS.filter(action=>action.icon==='easel')){
    assert.ok(fs.existsSync(require('node:path').join(__dirname,'../payload/content/menu-icons/new-easel.svg')),action.id);
  }
});
