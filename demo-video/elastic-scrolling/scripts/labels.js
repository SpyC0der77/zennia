const names=['Zennia · GitHub','MDN Web Docs','Figma — Sidebar spec','Linear — Roadmap','Notion — Release notes','YouTube','Hacker News','The Verge','Wikipedia — Elastic collision','Google Calendar','Gmail — Inbox','Spotify — Focus','Stack Overflow','Vercel — Deployments','Reddit — r/zen_browser','Dribbble — Motion','Apple Developer','CSS-Tricks','Can I use','Bluesky','Excalidraw','Cloudflare Dashboard','npm — marionette','Mozilla Developer','Docs — Scroll snapping','Arc Community','Product Hunt','Raycast Store','Pinterest — Desk setups','Weather'];
const tabs=gBrowser.visibleTabs.filter(t=>!t.pinned);
// tabs were inserted in reverse order
tabs.reverse().forEach((t,i)=>{gBrowser._setTabLabel(t,names[i]);});
gBrowser.selectedTab=tabs[0];
const a=document.querySelector('zen-workspace[active] .workspace-arrowscrollbox');a.scrollbox.scrollTop=0;
return tabs.map(t=>t.label).slice(0,4);
