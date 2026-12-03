return (async () => {
  const ws = window.gZenWorkspaces;
  const demo = ws.getWorkspaces().find(w => w.uuid === space.id);
  const before = ws.getWorkspaces().find(w => w.uuid === space.before);
  Services.ww.getWindowByName('zennia-settings', window)?.close();
  await ws.changeWorkspace(before);
  await new Promise(r => setTimeout(r, 500));
  const demoTabs = gBrowser.tabs.filter(t => t.getAttribute('zen-workspace-id') === demo.uuid);
  gBrowser.removeTabs(demoTabs, { animate: false, skipSessionStore: true });
  await ws.removeWorkspace(demo.uuid);
  await new Promise(r => setTimeout(r, 500));
  return { active: ws.activeWorkspace, spaces: ws.getWorkspaces().map(w => w.name), tabs: gBrowser.tabs.length, left: gBrowser.tabs.filter(t => t.getAttribute('zen-workspace-id') === demo.uuid).length };
})();
