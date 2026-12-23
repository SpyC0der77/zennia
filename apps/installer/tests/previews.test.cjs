const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { zenFor } = require('./zen.cjs');

const content = path.join(__dirname, '../payload/content');
const zen = zenFor();

function load(file, name) {
  const scope = { URL };
  vm.runInNewContext(fs.readFileSync(path.join(content, file), 'utf8'), scope, { filename: file });
  return scope[name];
}

const ZenniaPreviews = load('features/previews/previews.js', 'ZenniaPreviews');
const ZenniaMotion = load('shared/motion.js', 'ZenniaMotion');

// A small DOM stand-in: enough tree, attributes, listeners and geometry for the feature.
class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.nodeType = 1;
    this.parent = null;
    this.children = [];
    this.attrs = new Map();
    this.listeners = [];
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.hidden = false;
    this.id = '';
    this.className = '';
    this.label = '';
    this.textContent = '';
    this.rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    this.offsetWidth = 344;
    this.offsetHeight = 200;
  }
  get childElementCount() { return this.children.length; }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
  toggleAttribute(name, force) {
    const on = force === undefined ? !this.hasAttribute(name) : !!force;
    if (on) this.setAttribute(name, ''); else this.removeAttribute(name);
    return on;
  }
  getBoundingClientRect() { return this.rect; }
  closest(selector) {
    for (let node = this; node; node = node.parent) if (node.matches(selector)) return node;
    return null;
  }
  matches(selector) {
    if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1));
    const match = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (!match) return false;
    return this.attrs.has(match[1]) && (match[2] === undefined || this.attrs.get(match[1]) === match[2]);
  }
  contains(node) {
    for (let current = node; current; current = current.parent) if (current === this) return true;
    return false;
  }
  querySelector(selector) {
    const stack = [...this.children];
    while (stack.length) {
      const node = stack.shift();
      if (node.matches(selector)) return node;
      stack.push(...node.children);
    }
    return null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node) {
    this.append(node);
    return node;
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  addEventListener(type, handler, options) { this.listeners.push({ type, handler, options }); }
  removeEventListener(type, handler) {
    this.listeners = this.listeners.filter((listener) => !(listener.type === type && listener.handler === handler));
  }
  dispatch(type, event = {}) {
    for (const listener of this.listeners.filter((item) => item.type === type)) {
      listener.handler({ type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event });
    }
  }
}

function fakeBrowser({ essentials = true, integration } = {}) {
  const clock = { now: 0, nextId: 1, timers: new Map() };
  const window = new FakeElement('window');
  const body = new FakeElement('body');
  const byId = new Map();
  const nativePanel = new FakeElement('panel');
  byId.set('zen-integrations-panel', nativePanel);
  const state = {
    active: integration?.active ?? true,
    items: integration?.items ?? [],
    fetchedAt: integration?.fetchedAt ?? 0,
    error: integration?.error ?? null,
    refreshes: 0,
    opened: [],
    optedIn: [],
    optedOut: [],
  };
  if (integration) {
    const instance = {
      type: integration.type ?? integration.kind ?? 'messages',
      kind: 'messages',
      contextKey: integration.contextKey ?? 'test:context',
      displayName: integration.displayName ?? 'Test Service',
      composeUrl: null,
      homeUrl: 'https://example.com/',
      iconURL: '',
      accounts: [],
      slot: 0,
      constructor: { alwaysOn: false },
      ...integration,
    };
    window.gZenIntegrationsUI = {
      on_TabHoverStart() {},
      manager: {
        isAnchorTab: (tab) => tab.hasAttribute('test-integration'),
        integrationFor: (tab) => (tab.hasAttribute('test-integration') ? instance : null),
        isActive: () => state.active,
        status: () => ({ items: state.items, fetchedAt: state.fetchedAt, error: state.error, loading: false }),
        refresh: () => {
          state.refreshes++;
          return Promise.resolve();
        },
        optIn: (type) => {
          state.active = true;
          state.optedIn.push(type);
        },
        optOut: (type) => {
          state.active = false;
          state.optedOut.push(type);
        },
        openItem: (target, item, tab) => {
          state.opened.push({ target, item, tab });
          return Promise.resolve();
        },
      },
    };
    state.integration = instance;
  }
  const document = {
    body,
    documentElement: new FakeElement('html'),
    createElement: (tag) => new FakeElement(tag),
    createXULElement: (tag) => new FakeElement(tag),
    getElementById: (id) => byId.get(id) ?? null,
    l10n: {
      setAttributes(node, id, args) {
        node.setAttribute('data-l10n-id', id);
        if (args) node.setAttribute('data-l10n-args', JSON.stringify(args));
      },
    },
  };
  const container = new FakeElement('div');
  container.id = 'zen-essentials';
  container.rect = { top: 0, left: 0, right: 200, bottom: 600, width: 200, height: 600 };
  byId.set('zen-essentials', essentials ? container : null);
  body.append(container);
  const selected = makeTab('Selected', { selected: true });
  const gBrowser = { selectedTab: null, selectedBrowser: { getBoundingClientRect: () => ({ width: 1600, height: 1000 }) },
    getIcon: () => '' };

  Object.assign(window, {
    document,
    gBrowser,
    innerWidth: 1200,
    innerHeight: 800,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    openTrustedLinkIn: () => {},
    setTimeout(fn, ms) {
      const id = clock.nextId++;
      clock.timers.set(id, { at: clock.now + ms, fn, id });
      return id;
    },
    clearTimeout(id) { clock.timers.delete(id); },
  });

  function makeTab(label, { essential = true, pending = false, selected = false, url = 'https://mail.example.com/inbox' } = {}) {
    const tab = new FakeElement('tab');
    tab.className = 'tabbrowser-tab';
    tab.label = label;
    if (essential) tab.setAttribute(zen.name('zen-essential'), 'true');
    if (pending) tab.setAttribute('pending', 'true');
    tab.linkedPanel = pending ? '' : 'panel-' + label;
    tab.linkedBrowser = { currentURI: { spec: url } };
    tab.rect = { top: 40, left: 0, right: 200, bottom: 90, width: 200, height: 50 };
    if (!selected) container.append(tab);
    return tab;
  }
  gBrowser.selectedTab = selected;
  container.append(selected);

  const advance = (ms) => {
    const end = clock.now + ms;
    for (;;) {
      let next = null;
      for (const timer of clock.timers.values()) {
        if (timer.at <= end && (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id))) next = timer;
      }
      if (!next) break;
      clock.timers.delete(next.id);
      clock.now = next.at;
      next.fn();
    }
    clock.now = end;
  };

  const prefValues = new Map();
  const observers = new Set();
  const topicObservers = new Map();
  const Services = {
    locale: { appLocaleAsBCP47: 'en-US' },
    prefs: {
      getBoolPref: (name, fallback) => (prefValues.has(name) ? prefValues.get(name) : fallback),
      addObserver: (name, observer) => observers.add(observer),
      removeObserver: (name, observer) => observers.delete(observer),
      setBool(name, value) {
        prefValues.set(name, value);
        for (const observer of observers) observer.observe();
      },
    },
    obs: {
      addObserver: (observer, topic) => {
        if (!topicObservers.has(topic)) topicObservers.set(topic, new Set());
        topicObservers.get(topic).add(observer);
      },
      removeObserver: (observer, topic) => topicObservers.get(topic)?.delete(observer),
      notify(topic, data) {
        for (const observer of topicObservers.get(topic) ?? []) observer.observe(null, topic, data);
      },
    },
  };
  const thumbnails = {
    calls: [],
    captureTabPreviewThumbnail(browser, canvas) {
      this.calls.push({ browser, canvas });
      return Promise.resolve(true);
    },
  };
  const createMotion = (browserWindow) => ZenniaMotion.install(browserWindow);
  const originalHover = window.gZenIntegrationsUI?.on_TabHoverStart;
  const feature = ZenniaPreviews.install(window, { zen, Services, createMotion, PageThumbs: thumbnails });
  const card = () => body.children.find((node) => node.id === 'zennia-app-preview') ?? null;
  const visible = () => !!card() && !card().hidden;
  const all = (node) => [node, ...node.children.flatMap((child) => all(child))];
  const byClass = (root, cls) => all(root).filter((node) => node.className.split(/\s+/).includes(cls));
  return {
    window, container, body, document, gBrowser, makeTab, advance, Services, thumbnails, feature, clock,
    card, visible, nativePanel, state, all, byClass, originalHover,
  };
}

test('unread counts come from leading or parenthesised numbers in titles', () => {
  const { unreadCount } = ZenniaPreviews;
  assert.equal(unreadCount('(3) Inbox'), 3);
  assert.equal(unreadCount('Inbox (12) - Gmail'), 12);
  assert.equal(unreadCount('(99+) Feed'), 99);
  assert.equal(unreadCount('(12+) Chats'), 12);
  assert.equal(unreadCount('Inbox'), null);
  assert.equal(unreadCount(''), null);
  assert.equal(unreadCount(undefined), null);
  assert.equal(unreadCount('(0) Inbox'), null, 'zero unread shows no badge');
  assert.equal(unreadCount('Top 10 (2024)'), null, 'a four-digit year is not a count');
  assert.equal(unreadCount('Release (2024) notes (4)'), 4, 'a later small count still counts');
  assert.equal(unreadCount('Report (1234) draft'), null);
});

test('hovering an Essential shows the card after 450ms and hides 150ms after the pointer leaves', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('(3) Inbox');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(449);
  assert.equal(browser.visible(), false);
  browser.advance(1);
  assert.equal(browser.visible(), true);
  assert.equal(browser.card().children[0].children[1].children[0].textContent, '(3) Inbox');
  assert.equal(browser.card().children[0].children[2].textContent, '3');

  browser.container.dispatch('pointerout', { target: tab, relatedTarget: null });
  browser.advance(149);
  assert.equal(browser.visible(), true);
  browser.advance(1);
  assert.equal(browser.visible(), false);
});

test('a pointer that returns before the delay never opens the card', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(300);
  browser.container.dispatch('pointerout', { target: tab, relatedTarget: null });
  browser.advance(1000);
  assert.equal(browser.visible(), false);
});

test('an Essential with a Zen integration shows its content in Zennia’s peek card', () => {
  const now = Date.now();
  const browser = fakeBrowser({
    integration: {
      kind: 'messages',
      items: [{ sender: 'Ada', title: 'Hello', snippet: 'Hi there', time: now - 60000 }],
      fetchedAt: now,
    },
  });
  const nativeHover = browser.originalHover;
  assert.notEqual(browser.window.gZenIntegrationsUI.on_TabHoverStart, nativeHover, 'Zen hover panel is disabled');
  const tab = browser.makeTab('Mail');
  tab.setAttribute('test-integration', 'true');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.visible(), true);
  const card = browser.card();
  const thumb = browser.byClass(card, 'zennia-app-preview-thumb')[0];
  const integration = browser.byClass(card, 'zennia-app-preview-integration')[0];
  assert.equal(thumb.hidden, true);
  assert.equal(integration.hidden, false);
  const rows = browser.byClass(integration, 'zen-integrations-mail');
  assert.equal(rows.length, 1);
  assert.equal(browser.byClass(integration, 'zen-integrations-mail-sender')[0].textContent, 'Ada');
  assert.equal(browser.byClass(integration, 'zen-integrations-mail-subject')[0].textContent, 'Hello');
  assert.equal(browser.thumbnails.calls.length, 0, 'no thumbnail capture for an integration preview');
  assert.equal(browser.state.refreshes, 1);
  browser.feature.destroy();
  assert.equal(browser.window.gZenIntegrationsUI.on_TabHoverStart, nativeHover, 'destroy restores Zen hover');
});

test('Zen integration updates re-render loading states until items arrive', () => {
  const browser = fakeBrowser({ integration: { kind: 'messages', items: [], fetchedAt: 0 } });
  const tab = browser.makeTab('Mail');
  tab.setAttribute('test-integration', 'true');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  const integration = browser.byClass(browser.card(), 'zennia-app-preview-integration')[0];
  assert.equal(browser.byClass(integration, 'zen-integrations-message-text')[0].getAttribute('data-l10n-id'), 'zen-integrations-loading');
  browser.state.items = [{ sender: 'Ada', title: 'Hello', time: Date.now() }];
  browser.state.fetchedAt = Date.now();
  browser.Services.obs.notify('zen-integrations-updated', 'test:context');
  const rows = browser.byClass(integration, 'zen-integrations-mail');
  assert.equal(rows.length, 1);
});

test('clicking an integration item opens it with Zen and closes the card', () => {
  const browser = fakeBrowser({
    integration: {
      kind: 'messages',
      items: [{ sender: 'Ada', title: 'Hello', time: Date.now() }],
      fetchedAt: Date.now(),
    },
  });
  const tab = browser.makeTab('Mail');
  tab.setAttribute('test-integration', 'true');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  const integration = browser.byClass(browser.card(), 'zennia-app-preview-integration')[0];
  const row = browser.byClass(integration, 'zen-integrations-mail')[0];
  integration.dispatch('click', { target: row });
  assert.equal(browser.visible(), false);
  assert.equal(browser.state.opened.length, 1);
  assert.equal(browser.state.opened[0].item.title, 'Hello');
  assert.equal(browser.state.opened[0].tab, tab);
});

test('an inactive integration shows Zen’s enable prompt in the card', () => {
  const browser = fakeBrowser({
    integration: { kind: 'messages', items: [], fetchedAt: 0, active: false },
  });
  const tab = browser.makeTab('Mail');
  tab.setAttribute('test-integration', 'true');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  const integration = browser.byClass(browser.card(), 'zennia-app-preview-integration')[0];
  const message = browser.byClass(integration, 'zen-integrations-message-text')[0];
  assert.equal(message.getAttribute('data-l10n-id'), 'zen-integrations-prompt-messages');
  const enable = browser.byClass(integration, 'zen-raised-button').find((node) => node.getAttribute('data-action') === 'enable');
  assert.ok(enable);
  integration.dispatch('click', { target: enable });
  assert.equal(browser.state.optedIn.length, 1);
  assert.equal(browser.state.active, true);
});

test('the card stays while the pointer is on it and hides once it leaves', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  browser.container.dispatch('pointerout', { target: tab, relatedTarget: null });
  browser.card().dispatch('pointerenter');
  browser.advance(1000);
  assert.equal(browser.visible(), true);
  browser.card().dispatch('pointerleave');
  browser.advance(150);
  assert.equal(browser.visible(), false);
});

test('the selected tab and ordinary tabs never show the card', () => {
  const browser = fakeBrowser();
  const plain = browser.makeTab('Plain', { essential: false });
  browser.container.dispatch('pointerover', { target: plain });
  browser.advance(1000);
  assert.equal(browser.visible(), false);
  browser.container.dispatch('pointerover', { target: browser.gBrowser.selectedTab });
  browser.advance(1000);
  assert.equal(browser.visible(), false);
});

test('resting on another Essential swaps the card in place after a short delay, without a second card', () => {
  const browser = fakeBrowser();
  const first = browser.makeTab('First');
  const second = browser.makeTab('(12) Second');
  browser.container.dispatch('pointerover', { target: first });
  browser.advance(450);
  browser.container.dispatch('pointerout', { target: first, relatedTarget: second });
  browser.container.dispatch('pointerover', { target: second });
  assert.equal(browser.visible(), true);
  assert.equal(browser.card().children[0].children[1].children[0].textContent, 'First');
  browser.advance(ZenniaPreviews.SWAP_DELAY);
  assert.equal(browser.visible(), true);
  assert.equal(browser.card().children[0].children[1].children[0].textContent, '(12) Second');
  assert.equal(browser.body.children.filter((node) => node.id === 'zennia-app-preview').length, 1);
});

test('crossing another Essential on the way to the card keeps the card on the first tab', () => {
  const browser = fakeBrowser();
  const first = browser.makeTab('First');
  const second = browser.makeTab('Second');
  browser.container.dispatch('pointerover', { target: first });
  browser.advance(450);
  browser.container.dispatch('pointerout', { target: first, relatedTarget: second });
  browser.container.dispatch('pointerover', { target: second });
  browser.advance(40);
  browser.container.dispatch('pointerout', { target: second, relatedTarget: null });
  browser.card().dispatch('pointerenter', {});
  browser.advance(1000);
  assert.equal(browser.visible(), true);
  assert.equal(browser.card().children[0].children[1].children[0].textContent, 'First');
});

test('an unloaded tab shows the placeholder and makes no capture', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Cold', { pending: true });
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.visible(), true);
  const cold = browser.card().children[1].children[1];
  assert.equal(cold.hidden, false);
  assert.equal(cold.textContent, 'Not loaded. Click to open.');
  browser.advance(4000);
  assert.equal(browser.thumbnails.calls.length, 0);
});

test('a loaded tab captures immediately and refreshes every two seconds', async () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Live');
  // Captures resolve on a microtask, as the real ones do, so let each one finish before the next tick.
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.thumbnails.calls.length, 1);
  assert.equal(browser.thumbnails.calls[0].browser, tab.linkedBrowser);
  await settle();
  browser.advance(1999);
  assert.equal(browser.thumbnails.calls.length, 1);
  browser.advance(1);
  assert.equal(browser.thumbnails.calls.length, 2);
  await settle();
});

test('selecting, closing, blurring or dragging hides the card at once', () => {
  for (const event of ['TabSelect', 'TabClose', 'blur', 'dragstart', 'ZenCompactMode:Toggled']) {
    const browser = fakeBrowser();
    const tab = browser.makeTab('Docs');
    browser.container.dispatch('pointerover', { target: tab });
    browser.advance(450);
    assert.equal(browser.visible(), true, event);
    browser.window.dispatch(event, {});
    assert.equal(browser.visible(), false, event);
  }
});

test('the strip scrolling or Escape hides the card', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  browser.window.dispatch('scroll', { target: { nodeType: 1, contains: () => false } });
  assert.equal(browser.visible(), true, 'scrolling elsewhere keeps the card');
  browser.window.dispatch('scroll', { target: browser.container });
  assert.equal(browser.visible(), false);
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  browser.window.dispatch('keydown', { key: 'Escape' });
  assert.equal(browser.visible(), false);
});

test('clicking the card selects its tab and closes the card', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  browser.card().dispatch('click');
  assert.equal(browser.gBrowser.selectedTab, tab);
  assert.equal(browser.visible(), false);
});

test('the card is clamped inside the window and sits beside the sidebar', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  tab.rect = { top: 780, left: 0, right: 200, bottom: 830, width: 200, height: 50 };
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.card().style.left, '210px', 'content side of a left sidebar');
  assert.equal(browser.card().style.top, `${800 - 200 - 8}px`, 'bottom edge is clamped');
});

test('the preview displays the URL hostname without credentials', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs', { url: 'https://user:pass@example.org:8080/inbox' });
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.card().children[0].children[1].children[1].textContent, 'example.org');
});

test('the preference disables the feature live and turns it back on', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.Services.prefs.setBool('zennia.previews', false);
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(1000);
  assert.equal(browser.visible(), false);
  assert.equal(browser.container.listeners.length, 0, 'listeners are detached while disabled');
  browser.Services.prefs.setBool('zennia.previews', true);
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  assert.equal(browser.visible(), true);
});

test('destroy removes the card, listeners and timers', () => {
  const browser = fakeBrowser();
  const tab = browser.makeTab('Docs');
  browser.container.dispatch('pointerover', { target: tab });
  browser.advance(450);
  browser.feature.destroy();
  assert.equal(browser.card(), null);
  assert.equal(browser.container.listeners.length, 0);
  assert.equal(browser.window.listeners.length, 0);
  assert.equal(browser.clock.timers.size, 0);
  browser.Services.prefs.setBool('zennia.previews', false);
  browser.Services.prefs.setBool('zennia.previews', true);
  assert.equal(browser.container.listeners.length, 0, 'the preference observer was removed');
});

test('the feature does nothing when the Zen sidebar is missing', () => {
  const browser = fakeBrowser({ essentials: false });
  assert.equal(browser.visible(), false);
  assert.equal(browser.window.listeners.length, 0);
  browser.feature.destroy();
});

test('previews.css is scoped to the browser window and its own ids', () => {
  const css = fs.readFileSync(path.join(content, 'features/previews/previews.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /^@-moz-document url\("chrome:\/\/browser\/content\/browser\.xhtml"\)\s*\{/);
  const preludes = css.split('{').slice(0, -1).map((part) => part.split(/[{};]/).pop().trim());
  const selectors = preludes.filter((prelude) => prelude && !prelude.startsWith('@'));
  for (const selector of selectors) {
    if (/^(from|to|\d+%)$/.test(selector)) continue;
    for (const part of selector.split(',')) {
      assert.match(part.trim(), /^:root\[data-zennia\](\[[\w-]+\])* #zennia-app-preview(?![\w-])/, selector);
    }
  }
  assert.equal(/(^|[\s,(>+~])(browser|panel|menupopup|\*)(?![\w-])/.test(selectors.join(' ')), false);
  assert.match(css, /var\(--zennia-popup-surface\)/);
  assert.match(css, /var\(--zennia-folder\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
