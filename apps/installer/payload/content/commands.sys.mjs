/* Local command results in Zen's native URL bar. No navigation interception. */
export const ACTIONS = Object.freeze([
  {id:"archive", title:"Open Archive", aliases:["archive", "open archive", "view archive"], icon:"archive"},
  {id:"downloads", title:"Open Downloads", aliases:["downloads", "open downloads", "show downloads"], icon:"download"},
  {id:"split", title:"Split View", aliases:["split", "split view", "add split view", "split side by side"], command:"cmd_zenSplitViewVertical", icon:"sidebars"}, // zen.name() at use
  {id:"split-horizontal", title:"Split View Top to Bottom", aliases:["split top to bottom", "split horizontal", "horizontal split"], command:"cmd_zenSplitViewHorizontal", icon:"sidebars"}, // zen.name() at use
  {id:"unsplit", title:"Unsplit View", aliases:["unsplit", "unsplit view", "close split view"], command:"cmd_zenSplitViewUnsplit", icon:"sidebars"}, // zen.name() at use
  {id:"sidebar", title:"Toggle Sidebar", aliases:["sidebar", "toggle sidebar"], icon:"sidebars"},
  {id:"debug", title:"Toggle Debug Mode", aliases:["debug", "debug mode", "toggle debug", "toggle debug mode", "mock", "mock data"], icon:"debug"},
  {id:"debug-enable", title:"Enable Debug Mode", aliases:["enable debug"], icon:"debug"},
  {id:"debug-disable", title:"Disable Debug Mode", aliases:["disable debug"], icon:"debug"},
  {id:"debug-reset", title:"Reset Debug Data", aliases:["reset debug", "reset debug data", "reset mock", "reset mock data"], icon:"debug"},
  // Arc's names: "capture" lists Capture… first, and "easel" lists View Easels… and New Easel.
  {id:"easel-capture", title:"Capture…", aliases:["capture", "capture to easel", "screenshot to easel"], icon:"easel", shortcut:"capture"},
  {id:"easel-capture-full", title:"Capture Full Page", aliases:["capture full page", "full page capture", "capture page"], icon:"easel"},
  {id:"easels", title:"View Easels…", aliases:["view easels", "easels", "easel", "open easels", "show easels"], icon:"easel"},
  {id:"easel-new", title:"New Easel", aliases:["new easel", "create easel", "easel new", "easel"], icon:"easel", shortcut:"newEasel"},
  // The Library no longer shows Arc's export card, so exporting lives here.
  {id:"easels-export", title:"Export All Easels", aliases:["export easels", "export all easels", "save easels"], icon:"easel"},
]);

const EASEL_ACTIONS=["easel-capture","easel-capture-full","easel-new","easels","easels-export"];

export function matchActions(input) {
  const query=String(input).trim().toLowerCase().replace(/\s+/g," ").replace(/(…|\.\.\.)$/,"");
  // Require a deliberate prefix. URLs, search operators and unrelated phrases
  // never become commands; the native search result remains available.
  if(query.length<2)return [];
  const terms=action=>[action.title.toLowerCase().replace(/…$/,""),...action.aliases];
  // "cap" could still be a search for capital; the capture commands appear from "capt" on.
  return ACTIONS.filter(action=>!(action.id.startsWith("easel-capture")&&query.length<4)&&
    terms(action).some(alias=>alias.startsWith(query)))
    .sort((a,b)=>Number(terms(b).includes(query))-Number(terms(a).includes(query)));
}

const windows=new Set();
let provider=null, manager=null;

// Zen-version data is read on use, so the action list stays importable in tests.
const zenHelpers=()=>ChromeUtils.importESModule("chrome://zennia/content/zen.sys.mjs").zen;

function available(action,win) {
  if(!win?.Zennia||win.closed||win.document.documentElement.hasAttribute("data-zennia-native-urlbar"))return false;
  const zen=zenHelpers();
  if(["debug","debug-enable","debug-disable"].includes(action.id))return !!win.Zennia.debug?.available;
  if(action.id==="debug-reset")return !!win.Zennia.debug?.enabled;
  if(action.id==="archive"||action.id==="downloads")return win.Zennia.canOpenLibrary();
  if(EASEL_ACTIONS.includes(action.id)){
    if(!win.Zennia.easels)return false;
    return !action.id.startsWith("easel-capture")||win.Zennia.easels.canCapture();
  }
  if(!action.command)return true;
  const command=win.document.getElementById(zen.name(action.command));
  if(!command||command.getAttribute("disabled")==="true")return false;
  if(action.id==="unsplit")return !!win.gZenViewSplitter?.splitViewActive;
  return win.gBrowser.visibleTabs.length>=2;
}

async function run(action,win) {
  if(!available(action,win))return;
  const zen=zenHelpers();
  // Zen routes these through its commandset listener, not the browser's
  // controller dispatcher used by goDoCommand.
  if(action.command){
    win.document.getElementById(zen.name(action.command)).dispatchEvent(new win.Event("command",{bubbles:true}));
    return;
  }
  if(action.id==="sidebar"){win.Zennia.toggleDock();return;}
  if(action.id==="debug"){await win.Zennia.debug.toggle();return;}
  if(action.id==="debug-enable"){await win.Zennia.debug.enable();return;}
  if(action.id==="debug-disable"){await win.Zennia.debug.disable();return;}
  if(action.id==="debug-reset"){await win.Zennia.debug.reset();return;}
  if(action.id==="easel-capture"){win.Zennia.easels.startCapture();return;}
  if(action.id==="easel-capture-full"){await win.Zennia.easels.captureFullPage();return;}
  if(action.id==="easel-new"){await win.Zennia.easels.newEasel();return;}
  if(action.id==="easels"){await win.Zennia.easels.showEasels();return;}
  if(action.id==="easels-export"){await win.Zennia.easels.exportAll();return;}
  const library=win.document.querySelector(zen.name("zen-library"));
  if(zen.features.library!=="native"||!library){
    if(action.id==="downloads"){
      win.Zennia.hideDownloads();
      await win.Zennia.setRail(false);
      win.BrowserCommands.downloadsUI();
    }else await win.Zennia.setRail(true);
    return;
  }
  if(action.id==="downloads")library.activeTab="downloads";
  else {
    win.Services.prefs.setBoolPref(zen.pref("zen.library.history.closed-tabs"),true);
    library.activeTab="history";
    await library.updateComplete;
    const section=library.querySelector(zen.name("zen-library-history-section"));
    if(section){
      section.activeFilters.delete("source:history");
      section.activeFilters.add("source:closed");
      section.onFiltersChanged();
      section.requestUpdate();
    }
  }
  await win.Zennia.setRail(true);
}

export function install(win) {
  windows.add(win);
  if(!provider){
    const {UrlbarProvider}=ChromeUtils.importESModule("moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs");
    const {UrlbarShared}=ChromeUtils.importESModule("chrome://browser/content/urlbar/UrlbarShared.mjs");
    const {UrlbarResult}=ChromeUtils.importESModule("chrome://browser/content/urlbar/UrlbarResult.mjs");
    const {ProvidersManager}=ChromeUtils.importESModule("moz-src:///browser/components/urlbar/UrlbarProvidersManager.sys.mjs");
    manager=ProvidersManager.getInstanceForSap("urlbar");
    provider=new class ZenniaCommandProvider extends UrlbarProvider {
      contexts=new WeakMap();
      get type(){return UrlbarShared.PROVIDER_TYPE.PROFILE;}
      async isActive(context,controller){
        const target=controller.browserWindow;
        if(!windows.has(target)||context.searchMode||context.restrictInSearchMode())return false;
        this.contexts.set(context,target);
        return matchActions(context.searchString).some(action=>available(action,target));
      }
      async startQuery(context,add){
        const target=this.contexts.get(context);
        const zen=zenHelpers();
        for(const [index,action] of matchActions(context.searchString).filter(a=>available(a,target)).entries()){
          add(this,new UrlbarResult({type:UrlbarShared.RESULT_TYPE.DYNAMIC,source:UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
            suggestedIndex:index+1,payload:{dynamicType:"zennia-command",commandId:action.id,title:action.id==="debug"?`${target.Zennia.debug.enabled?"Disable":"Enable"} Debug Mode`:action.title,input:context.searchString,
              hint:(action.shortcut&&target.Zennia.easels?.shortcuts?.[action.shortcut])||"Run command",
              icon:action.icon==="archive"?zen.url("chrome://browser/content/zen-images/downloads/archive.svg"):
                action.icon==="download"?"chrome://browser/skin/downloads/downloads.svg":
                  action.icon==="debug"?"chrome://zennia/content/spaces.svg":
                  action.icon==="easel"?"chrome://zennia/content/menu-icons/new-easel.svg":
                  action.id==="sidebar"?zen.url("chrome://browser/skin/zen-icons/sidebar.svg"):zen.url("chrome://browser/skin/zen-icons/split.svg")}}));
        }
      }
      getViewTemplate(){
        return {attributes:{selectable:true},children:[
          {name:"icon",tag:"img",attributes:{class:"urlbarView-favicon","aria-hidden":"true"}},
          {name:"title",tag:"span",attributes:{class:"urlbarView-title"}},
          {name:"hint",tag:"span"},
        ]};
      }
      getViewUpdate(result){return {
        icon:{attributes:{src:result.payload.icon}},title:{textContent:result.payload.title},hint:{textContent:result.payload.hint||"Run command"},
      };}
      onEngagement(context,controller,details){
        const action=ACTIONS.find(a=>a.id===details.result?.payload.commandId);
        const target=controller.browserWindow;
        if(action&&windows.has(target))void run(action,target).catch(error=>{
          console.error("[Zennia] Command failed",error);
          const status=target.document.getElementById("zennia-live-status");
          if(status)status.textContent=`${action.title} failed. Please try again.`;
        });
      }
    };
    manager.registerProvider(provider);
  }
  return ()=>{
    windows.delete(win);
    if(!windows.size&&provider){manager.unregisterProvider(provider);provider=null;manager=null;}
  };
}
