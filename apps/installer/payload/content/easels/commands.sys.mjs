/* The Easels commands in the Command Bar (commands.sys.mjs lists them after its own).
   Arc's names: "capture" lists Capture… first, and "easel" lists View Easels… and New Easel.
   Each command runs through window.Zennia.easels (features/easels/easels.js). */
const easels=win=>win.Zennia.easels;
const canCapture=win=>!!easels(win)&&easels(win).canCapture();
const hasEasels=win=>!!easels(win);
// The command's shortcut, shown in place of "Run command".
const shortcut=name=>win=>easels(win)?.shortcuts?.[name];

export const EASEL_ACTIONS=[
  // "cap" could still be a search for capital; the capture commands appear from "capt" on.
  {id:"easel-capture", title:"Capture…", aliases:["capture", "capture to easel", "screenshot to easel"], icon:"easel", minQuery:4,
    available:canCapture, hint:shortcut("capture"), run:win=>easels(win).startCapture()},
  {id:"easel-capture-full", title:"Capture Full Page", aliases:["capture full page", "full page capture", "capture page"], icon:"easel", minQuery:4,
    available:canCapture, run:win=>easels(win).captureFullPage()},
  {id:"easels", title:"View Easels…", aliases:["view easels", "easels", "easel", "open easels", "show easels"], icon:"easel",
    available:hasEasels, run:win=>easels(win).showEasels()},
  {id:"easel-new", title:"New Easel", aliases:["new easel", "create easel", "easel new", "easel"], icon:"easel",
    available:hasEasels, hint:shortcut("newEasel"), run:win=>easels(win).newEasel()},
  // The Library shows no export card, unlike Arc's, so exporting is a command.
  {id:"easels-export", title:"Export All Easels", aliases:["export easels", "export all easels", "save easels"], icon:"easel",
    available:hasEasels, run:win=>easels(win).exportAll()},
];
