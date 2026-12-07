// Closes Wikipedia's fundraising banner on the selected tab, the way a reader would.
const { Marionette } = require(process.argv[2]);
(async () => {
  const m = await Marionette.connect(2828);
  await m.send('Marionette:SetContext', { value: 'content' });
  const r = await m.execute(`
    const cn = document.getElementById('centralNotice');
    if (!cn || !cn.children.length) return 'none';
    const els = [...cn.querySelectorAll('button, a, [role=button], span, div')];
    const text = e => (e.textContent||'').trim();
    const hit = els.find(e => /^close\b/i.test(text(e)) && text(e).length < 12)
      || els.find(e => /close/i.test(e.getAttribute('aria-label')||''))
      || els.find(e => /(^|[-_ ])close/i.test(typeof e.className === 'string' ? e.className : ''));
    if (hit) { hit.click(); return 'clicked ' + (hit.textContent || hit.getAttribute('class') || '').trim().slice(0,30); }
    return 'no close: ' + cn.textContent.trim().slice(0,60);
  `);
  console.log(r);
  await m.close();
})().catch(e => { console.error(e.message); process.exit(1); });
