/* The sidebar's update pill and its card. The pill only opens the card; downloading and
   restarting happen from the card's own button. The work itself is in updater.sys.mjs. */
var ZenniaUpdates = {
  install(window, { el, icon, PrivateBrowsingUtils, zen }) {
    if (PrivateBrowsingUtils.isWindowPrivate(window)) return { destroy() {} };
    const { ZenniaUpdater: updater } = window.ChromeUtils.importESModule('chrome://zennia/content/updater.sys.mjs');
    const { changelog, shortVersion } = window.ChromeUtils.importESModule('chrome://zennia/content/update-data.mjs');
    const { document } = window;

    const button = el('button', { id: 'zennia-update-button', type: 'button', hidden: true, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
    const pillIcon = el('span', { class: 'zennia-update-icon', 'aria-hidden': 'true' });
    const pillLabel = el('span', { class: 'zennia-update-label' });
    button.append(pillIcon, pillLabel);

    const popup = el('div', { id: 'zennia-update-popup', popover: 'auto', role: 'dialog', tabindex: '-1', 'aria-labelledby': 'zennia-update-title' });
    const header = el('header', { class: 'zennia-update-header' });
    const title = el('h2', { id: 'zennia-update-title' });
    const message = el('p', { class: 'zennia-update-message', role: 'status' });
    header.append(title, message);
    const notes = el('div', { class: 'zennia-update-notes', tabindex: '0', role: 'region', 'aria-label': 'What’s new' });
    const footer = el('footer', { class: 'zennia-update-footer' });
    const progress = el('div', { class: 'zennia-update-progress', role: 'progressbar', 'aria-label': 'Update progress', 'aria-valuemin': '0', 'aria-valuemax': '100' });
    const bar = el('span');
    progress.append(bar);
    const secondary = el('button', { type: 'button', class: 'zennia-update-secondary' });
    const primary = el('button', { type: 'button', class: 'zennia-update-primary', autofocus: '' });
    footer.append(progress, secondary, primary);
    popup.append(header, notes, footer);
    document.body.append(popup);
    // The browser opens and closes the card from the pill, including a click on the pill while it is open.
    button.popoverTargetElement = popup;

    const place = () => {
      const foot = document.getElementById(zen.name('zen-sidebar-foot-buttons'));
      const gift = document.getElementById('zennia-gift-button');
      if (foot && gift?.parentNode === foot && gift.nextElementSibling !== button) gift.after(button);
      else if (foot && button.parentNode !== foot) foot.append(button);
    };
    const observer = new window.MutationObserver(place);
    observer.observe(document.getElementById('navigator-toolbox'), { childList: true, subtree: true });
    place();

    // The card grows upwards from the pill, so only its bottom edge needs placing.
    popup.addEventListener('beforetoggle', event => {
      if (event.newState !== 'open') return;
      const r = button.getBoundingClientRect();
      popup.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 348)) + 'px';
      popup.style.bottom = window.innerHeight - r.top + 8 + 'px';
      notes.scrollTop = 0;
    });
    popup.addEventListener('toggle', event => button.setAttribute('aria-expanded', String(event.newState === 'open')));
    const close = () => { if (popup.matches(':popover-open')) popup.hidePopover(); };

    const openRelease = tag => {
      close();
      window.openTrustedLinkIn(`https://github.com/SpyC0der77/zennia/releases/tag/${encodeURIComponent(tag)}`, 'tab');
    };
    const releaseNotes = { label: 'Release notes', run: () => openRelease(updater.release.tag_name) };
    // What the pill and card say and offer in each state. Without `primary` the card shows progress.
    function view() {
      const version = shortVersion(updater.release);
      switch (updater.state) {
        case 'downloading': return { pill: updater.progress === null ? 'Updating' : `${Math.round(updater.progress)}%`, title: `Zennia ${version}`, message: updater.progress === null ? 'Downloading…' : `Downloading… ${Math.round(updater.progress)}%`, progress: updater.progress };
        case 'applying': return { pill: 'Installing', title: `Zennia ${version}`, message: 'Installing…', progress: null };
        case 'restarting': return { pill: 'Restarting', title: `Zennia ${version}`, message: 'Restarting Zen…', progress: null };
        case 'removing': return { pill: 'Please wait', title: `Zennia ${version}`, message: 'Zennia is being removed.', progress: null };
        case 'ready': return { pill: 'Ready', icon: 'reload', title: `Zennia ${version} is ready`,
          message: updater.error || (privateWindowOpen() ? 'Restart Zen to finish. Your tabs reopen, but private windows don’t.' : 'Restart Zen to finish. Your tabs reopen.'),
          failed: !!updater.error, secondary: { label: 'Later', run: close }, primary: { label: 'Restart Zen', run: () => void updater.restart() } };
        case 'error': return { pill: 'Failed', icon: 'reload', title: 'Couldn’t update', message: updater.problem, failed: true,
          secondary: updater.needsInstaller ? { label: 'Try again', run: () => void updater.download() } : releaseNotes,
          primary: updater.needsInstaller ? { label: 'Get installer', run: () => openRelease(updater.release.tag_name) } : { label: 'Try again', run: () => void updater.download() } };
        default: return { pill: 'Update', icon: 'download', title: `Zennia ${version}`, message: 'A new version is ready to install.',
          secondary: releaseNotes, primary: { label: 'Update', run: () => void updater.download() } };
      }
    }
    function privateWindowOpen() {
      return [...window.Services.wm.getEnumerator('navigator:browser')].some(win => PrivateBrowsingUtils.isWindowPrivate(win));
    }

    // A circle that fills with the download, or turns while the amount is unknown.
    const ring = icon('stop');
    ring.setAttribute('class', 'zennia-update-ring');
    ring.replaceChildren(...['track', 'value'].map(part => {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      for (const [key, value] of Object.entries({ class: part, cx: 12, cy: 12, r: 9, pathLength: 100 })) circle.setAttribute(key, value);
      return circle;
    }));

    const actions = new Map();
    for (const node of [primary, secondary]) node.addEventListener('click', () => actions.get(node)?.run());
    function act(node, action) {
      actions.set(node, action);
      node.hidden = !action;
      if (action) node.textContent = action.label;
    }
    let shownRelease, shownIcon;
    function render() {
      button.hidden = !updater.release;
      if (!updater.release) { close(); return; }
      const next = view();
      const busy = !next.primary;
      button.toggleAttribute('data-ready', updater.state === 'ready');
      button.setAttribute('aria-label', `Zennia update: ${next.pill}`);
      pillLabel.textContent = next.pill;
      const name = busy ? 'ring' : next.icon;
      if (shownIcon !== name) { shownIcon = name; pillIcon.replaceChildren(busy ? ring : icon(name)); }
      title.textContent = next.title;
      // The status is announced, so it is only written when it changes.
      if (message.textContent !== next.message) message.textContent = next.message;
      message.toggleAttribute('data-failed', !!next.failed);
      for (const node of [ring, progress]) {
        node.toggleAttribute('data-unknown', next.progress === null);
        node.style.setProperty('--progress', next.progress ?? 25);
      }
      progress.hidden = !busy;
      if (busy && next.progress !== null) progress.setAttribute('aria-valuenow', Math.round(next.progress));
      else progress.removeAttribute('aria-valuenow');
      // Keep keyboard focus in the card when the button it was on goes away.
      const focused = busy && footer.contains(document.activeElement);
      act(secondary, next.secondary);
      act(primary, next.primary);
      if (focused) popup.focus();
      if (shownRelease !== updater.release) {
        shownRelease = updater.release;
        renderNotes(changelog(updater.release.body));
      }
    }
    function renderNotes(blocks) {
      notes.replaceChildren();
      notes.hidden = !blocks.length;
      let list = null;
      for (const { type, parts } of blocks) {
        const node = el(type === 'item' ? 'li' : type === 'heading' ? 'h3' : 'p');
        for (const { text, style } of parts) node.append(style ? el(style, {}, text) : document.createTextNode(text));
        if (type !== 'item') { list = null; notes.append(node); continue; }
        if (!list) notes.append(list = el('ul'));
        list.append(node);
      }
    }
    updater.listeners.add(render); render();

    // After the restart that finishes an update, say so once.
    const toastScope = {};
    let toastTimer;
    void updater.takeFinished?.().then(version => {
      if (!version || stopped) return;
      window.Services.scriptloader.loadSubScript('chrome://zennia/content/shared/toast.js', toastScope, 'UTF-8');
      const dismiss = () => toastScope.ZenniaToast.close(window, 'updated');
      toastScope.ZenniaToast.show(window, { id: 'updated', kind: 'success', title: `Zennia updated to ${version}`,
        action: { label: 'What’s new', run: () => { dismiss(); openRelease('v' + version); } } });
      toastTimer = window.setTimeout(dismiss, 12000);
    }).catch(error => window.console.error('[Zennia updates]', error));

    let stopped = false;
    async function poll() {
      try { await updater.check(); }
      finally { if (!stopped) pollTimer = window.setTimeout(poll, 6 * 60 * 60 * 1000); }
    }
    let pollTimer = window.setTimeout(poll, 30000);
    return { destroy() {
      stopped = true; observer.disconnect(); updater.listeners.delete(render);
      window.clearTimeout(pollTimer); window.clearTimeout(toastTimer);
      toastScope.ZenniaToast?.close(window, 'updated');
      popup.remove(); button.remove();
    } };
  },
};
