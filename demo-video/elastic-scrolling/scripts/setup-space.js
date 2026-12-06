return (async () => {
  const ws = window.gZenWorkspaces;
  const before = ws.activeWorkspace;
  const created = await ws.createAndSaveWorkspace('Demo', undefined, false);
  const id = created?.uuid ?? ws.getWorkspaces().at(-1).uuid;
  await ws.changeWorkspace(ws.getWorkspaces().find(w => w.uuid === id));
  await new Promise(r => setTimeout(r, 600));
  const sites = [
    ['Zennia · GitHub', '#24292f', 'Z'], ['MDN Web Docs', '#1b1b1b', 'M'], ['Figma — Sidebar spec', '#a259ff', 'F'],
    ['Linear — Roadmap', '#5e6ad2', 'L'], ['Notion — Release notes', '#191919', 'N'], ['YouTube', '#ff0000', '▶'],
    ['Hacker News', '#ff6600', 'Y'], ['The Verge', '#e2127a', 'V'], ['Wikipedia — Elastic collision', '#636466', 'W'],
    ['Google Calendar', '#1a73e8', '31'], ['Gmail — Inbox', '#ea4335', 'G'], ['Spotify — Focus', '#1db954', 'S'],
    ['Stack Overflow', '#f48024', 'S'], ['Vercel — Deployments', '#000000', '▲'], ['Reddit — r/zen_browser', '#ff4500', 'R'],
    ['Dribbble — Motion', '#ea4c89', 'D'], ['Apple Developer', '#555555', ''], ['CSS-Tricks', '#ff7a18', '*'],
    ['Can I use', '#e66a2c', 'C'], ['Bluesky', '#0085ff', 'B'], ['Excalidraw', '#6965db', 'E'],
    ['Cloudflare Dashboard', '#f38020', 'C'], ['npm — marionette', '#cb3837', 'n'], ['Mozilla Developer', '#000000', 'm'],
    ['Docs — Scroll snapping', '#0f9d58', 'D'], ['Arc Community', '#fcbf49', 'A'], ['Product Hunt', '#da552f', 'P'],
    ['Raycast Store', '#ff6363', 'R'], ['Pinterest — Desk setups', '#e60023', 'P'], ['Weather', '#4fa3f7', '☀'],
  ];
  const sys = Services.scriptSecurityManager.getSystemPrincipal();
  const tabs = [];
  for (const [title, color, letter] of sites) {
    const tab = gBrowser.addTrustedTab('about:blank', { createLazyBrowser: true, inBackground: true, skipAnimation: true, lazyTabTitle: title });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${color}"/><text x="16" y="22" font-family="Segoe UI, sans-serif" font-size="${letter.length > 1 ? 13 : 18}" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
    gBrowser.setIcon(tab, 'data:image/svg+xml,' + encodeURIComponent(svg), null, sys);
    tabs.push(tab);
  }
  gBrowser.selectedTab = tabs[0];
  await new Promise(r => setTimeout(r, 800));
  return { before, id, tabs: gBrowser.visibleTabs.length };
})();
