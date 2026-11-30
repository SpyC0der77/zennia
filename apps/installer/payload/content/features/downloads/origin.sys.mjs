// The source context can close before another window hydrates its download list.
const littleWindowDownloads = new WeakSet();

export function downloadOrigin(download, littleWindowAttribute) {
  if (littleWindowDownloads.has(download)) return { little: true, window: null };
  const sourceWindow = BrowsingContext.get(download.source?.browsingContextId ?? 0)?.topChromeWindow;
  const little = !!sourceWindow?.document.documentElement.hasAttribute(littleWindowAttribute);
  if (little) littleWindowDownloads.add(download);
  return { little, window: sourceWindow };
}
