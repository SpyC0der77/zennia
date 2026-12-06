return (async () => {
  const item=[...document.querySelectorAll('menuitem')].find(m=>m.getAttribute('label')==='Settings'&&m.getAttribute('image')?.includes('settings.svg'));
  item.doCommand();
  await new Promise(r=>setTimeout(r,1500));
  const w=Services.ww.getWindowByName('zennia-settings',window);
  const s=w.document.querySelector('body');
  return {x:w.screenX,y:w.screenY,w:w.outerWidth,h:w.outerHeight,dpr:w.devicePixelRatio,html:s.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/\s+/g,' ').slice(0,9000)};
})();
