return (async()=>{
const wait=ms=>new Promise(r=>setTimeout(r,ms));
Services.prefs.setIntPref("ui.systemUsesDarkTheme", 0);
const S=ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;
for(const e of await S.list()) await S.remove(e.id);
const keepUrls=["https://time.gov/","https://en.wikipedia.org/wiki/Claude_Monet"];
const sys=Services.scriptSecurityManager.getSystemPrincipal();
let monet=[...gBrowser.tabs].find(t=>t.linkedBrowser?.currentURI?.spec.startsWith(keepUrls[1]));
let clock=[...gBrowser.tabs].find(t=>t.linkedBrowser?.currentURI?.spec.startsWith(keepUrls[0]));
if(!clock) clock=gBrowser.addTrustedTab(keepUrls[0]);
if(!monet) monet=gBrowser.addTrustedTab(keepUrls[1]);
gBrowser.selectedTab=monet;
const junk=[...gBrowser.tabs].filter(t=>!t.pinned && !t.hasAttribute('zen-empty-tab') && !t.hasAttribute('zen-essential') && t!==monet && t!==clock);
gBrowser.removeTabs(junk,{animate:false, skipPermitUnload:true});
// order: clock then monet
gBrowser.moveTabAfter?.(monet, clock);
// load essentials so previews are live
for(const t of [...gBrowser.tabs].filter(t=>t.hasAttribute('zen-essential'))){ gBrowser.selectedTab=t; await wait(1200); }
gBrowser.selectedTab=clock; await wait(1500);
gBrowser.selectedTab=monet; await wait(800);
monet.linkedBrowser.loadURI(Services.io.newURI(keepUrls[1]),{triggeringPrincipal:sys});
await wait(2500);
const e=await S.create("Monet Study"); await S.setLastUsed(e.id);
window.resizeTo(1440,900); window.moveTo(240,90);
gURLBar.value=""; 
return [...gBrowser.tabs].filter(t=>!t.hidden).map(t=>{const r=t.getBoundingClientRect(); return [t.label.slice(0,20), Math.round(r.x+r.width/2+mozInnerScreenX), Math.round(r.y+r.height/2+mozInnerScreenY), t.hasAttribute('zen-essential')]});
})();
