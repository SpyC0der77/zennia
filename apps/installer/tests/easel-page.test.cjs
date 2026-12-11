// Static checks for the Easels canvas page. Behaviour in Zen is verified on the development instance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAYLOAD = path.join(__dirname, '..', 'payload');
const EASEL_DIR = path.join(PAYLOAD, 'content', 'easels');
const read = name => fs.readFileSync(path.join(EASEL_DIR, name), 'utf8');
const markup = read('easel.xhtml');
const script = read('easel.js');
const css = read('easel.css');

const VOID = new Set(['meta', 'link', 'img', 'input', 'br', 'hr']);
const TAG = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;

// A tag-balance check that stands in for an XML parser: every element closes in order, and text has no stray '<' or bare '&'.
function markupProblems(source) {
  const body = source.replace(/<\?xml[\s\S]*?\?>/, '').replace(/<!DOCTYPE[^>]*>/i, '').replace(/<!--[\s\S]*?-->/g, '');
  const problems = [];
  const stack = [];
  for (const [, closing, name, , selfClosing] of body.matchAll(TAG)) {
    if (closing) {
      const open = stack.pop();
      if (open !== name) problems.push(`</${name}> closes <${open ?? ''}>`);
    } else if (!selfClosing && !VOID.has(name)) {
      stack.push(name);
    }
  }
  if (stack.length) problems.push(`unclosed: ${stack.join(', ')}`);
  const text = body.replace(TAG, '');
  if (text.includes('<')) problems.push('stray "<" in text');
  if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(text)) problems.push('bare "&" in text');
  return problems;
}

test('easel.xhtml is well-formed markup', () => {
  assert.deepEqual(markupProblems(markup), []);
});

test('the tag checker rejects broken markup', () => {
  assert.notDeepEqual(markupProblems('<div><span></div></span>'), []);
  assert.notDeepEqual(markupProblems('<p>a & b</p>'), []);
  assert.deepEqual(markupProblems('<p>a &amp; <img src="x" /></p>'), []);
});

test('the CSP allows local file images and chrome fonts only', () => {
  const csp = markup.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
  const directive = name => csp.split(';').map(part => part.trim()).find(part => part.startsWith(`${name} `)) || '';
  assert.match(directive('img-src'), /chrome:/);
  assert.match(directive('img-src'), /\bfile:/);
  assert.match(directive('img-src'), /\bdata:/);
  assert.match(directive('img-src'), /\bblob:/);
  assert.match(directive('font-src'), /chrome:/);
  assert.match(directive('script-src'), /chrome:/);
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-/);
});

test('easel.js listens for the store change and refresh topics', () => {
  assert.match(script, /const CHANGED_TOPIC = "zennia-easels-changed"/);
  assert.match(script, /const REFRESH_TOPIC = "zennia-easels-refresh"/);
  assert.match(script, /addObserver\(changeObserver, CHANGED_TOPIC\)/);
  assert.match(script, /removeObserver\(changeObserver, CHANGED_TOPIC\)/);
  assert.match(script, /notifyObservers\(null, REFRESH_TOPIC/);
});

test('easel.js loads the store from the chrome URL and guards the import', () => {
  assert.match(script, /STORE_URL = "chrome:\/\/zennia\/content\/easels\/store\.sys\.mjs"/);
  assert.match(script, /ChromeUtils\.importESModule\(STORE_URL\)/);
  assert.match(script, /Restart Zen after installing Zennia/);
});

test('easel.js parses as a classic script', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'easel.js' }));
});

test('private windows cannot initialize the capture feature or read the easel page store', () => {
  const privateWindow = {};
  const PrivateBrowsingUtils = { isWindowPrivate: window => window === privateWindow };
  const message = {};
  vm.runInNewContext(script, {
    window: { browsingContext: { topChromeWindow: privateWindow } },
    document: { readyState: 'complete', getElementById: () => message },
    ChromeUtils: {
      importESModule(url) {
        assert.equal(url, 'resource://gre/modules/PrivateBrowsingUtils.sys.mjs');
        return { PrivateBrowsingUtils };
      },
    },
  });
  assert.equal(message.textContent, 'Easels are unavailable in private windows.');
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(PAYLOAD, 'content/features/easels/easels.js'), 'utf8'), sandbox);
  const zen = { features: { library: 'native' } };
  assert.equal(sandbox.ZenniaEasels.install(privateWindow, { PrivateBrowsingUtils, zen }), null);
});

test('Easels stay off on Zen versions without the native Library', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(PAYLOAD, 'content/features/easels/easels.js'), 'utf8'), sandbox);
  const PrivateBrowsingUtils = { isWindowPrivate: () => false };
  assert.equal(sandbox.ZenniaEasels.install({}, { PrivateBrowsingUtils, zen: { features: { library: 'menu' } } }), null);
});

test('every element id the script looks up exists in easel.xhtml', () => {
  const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]));
  const lookups = [...script.matchAll(/byId\("([^"]+)"\)|getElementById\("([^"]+)"\)/g)].map(match => match[1] || match[2]);
  assert.ok(lookups.length > 0);
  assert.deepEqual(lookups.filter(id => !ids.has(id)), []);
});

test('the page references only its own stylesheet, script and chrome assets', () => {
  assert.match(markup, /href="chrome:\/\/zennia\/content\/easels\/easel\.css"/);
  assert.match(markup, /src="chrome:\/\/zennia\/content\/easels\/easel\.js"/);
  for (const weight of [400, 500, 600]) {
    assert.ok(fs.existsSync(path.join(PAYLOAD, 'content', `geist-${weight}.woff2`)), `geist-${weight}.woff2`);
    assert.match(css, new RegExp(`geist-${weight}\\.woff2`));
  }
  assert.doesNotMatch(css, /url\((?!\s*"chrome:)/);
  assert.doesNotMatch(markup + script, /https?:\/\/(?!www\.w3\.org)/);
});

test('the stylesheet names no catch-all selector or browser surface', () => {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').split('{').slice(0, -1).map(part => part.split('}').pop().trim());
  for (const selector of selectors) {
    assert.doesNotMatch(selector, /(^|[\s,>+~])\*(?![\w-])/, selector);
    assert.doesNotMatch(selector, /\b(browser|menupopup|panel)\b/, selector);
  }
});

test('the board follows Arc: no header bar, tools in Arc order at the bottom left, share at the bottom right', () => {
  assert.doesNotMatch(markup, /<header class="bar"/);
  const tools = [...markup.matchAll(/data-tool="([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(tools, ['select', 'image', 'text', 'ellipse', 'rect', 'arrow', 'pen']);
  for (const id of ['title', 'tools', 'palette', 'stepper', 'split-button', 'share', 'share-pop']) {
    assert.match(markup, new RegExp(`id="${id}"`), id);
  }
  const toolsRule = css.match(/#tools\s*\{([^}]+)\}/)[1];
  const cornerRule = css.match(/#corner\s*\{([^}]+)\}/)[1];
  assert.match(toolsRule, /(?:^|;)\s*left\s*:\s*12px\s*(?=;|$)/);
  assert.match(toolsRule, /(?:^|;)\s*bottom\s*:\s*12px\s*(?=;|$)/);
  assert.match(cornerRule, /(?:^|;)\s*right\s*:\s*12px\s*(?=;|$)/);
  assert.match(cornerRule, /(?:^|;)\s*bottom\s*:\s*12px\s*(?=;|$)/);
});

test('every icon and favicon the easel page and capture overlay name exists', () => {
  const overlayCss = fs.readFileSync(path.join(PAYLOAD, 'content', 'features', 'easels', 'easels.css'), 'utf8');
  const urls = [...(css + overlayCss + markup).matchAll(/chrome:\/\/zennia\/content\/([\w/.-]+\.svg)/g)].map(match => match[1]);
  assert.ok(urls.length >= 20);
  for (const file of new Set(urls)) assert.ok(fs.existsSync(path.join(PAYLOAD, 'content', file)), file);
  const classes = [...script.matchAll(/\b(?:icon|iconButton)\("([a-z]+)"/g)].map(match => match[1]);
  for (const name of new Set(classes)) assert.match(css, new RegExp(`\\.icon-${name} \\{`), name);
});

test('drawn items use the eleven Arc palette names, so ink follows the light or dark text colour', () => {
  assert.match(script, /\["ink", "Black", "var\(--text\)"\]/);
  assert.equal([...script.matchAll(/^  \["[a-z]+", "[A-Za-z ]+", "[^"]+"\],$/gm)].length, 11);
});
