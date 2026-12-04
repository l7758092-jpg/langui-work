// 合成数据：跨月周选择、说明截断、进度筛选。不读取真实工作库。
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');
const assert = require('assert');

const puppeteerPath = process.env.PUPPETEER_CORE
  || (() => { try { return require.resolve('puppeteer-core'); } catch (e) { return '/workspace/langui/test/node_modules/puppeteer-core'; } })();
const puppeteer = require(puppeteerPath);
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
assert(chrome, '找不到 Chrome');

const srcDir = __dirname;
const LONG = '进'.repeat(160) + '\nTAIL_KEEP <b>不是标签</b>';
const SHORT = '2/19 导出';

function build(tasks, name){
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-week-'));
  fs.mkdirSync(path.join(root, 'restore', 'src'), {recursive: true});
  fs.mkdirSync(path.join(root, 'build'), {recursive: true});
  for (const file of ['app.js', 'app.html', 'build.py']) fs.copyFileSync(path.join(srcDir, file), path.join(root, 'restore', 'src', file));
  const dataPath = path.join(root, 'build', 'data.json');
  fs.writeFileSync(dataPath, JSON.stringify({version: 'synthetic', tasks, social: [], platforms: []}));
  const out = path.join(root, name);
  const built = spawnSync('python3', [path.join(srcDir, 'build.py')], {env: Object.assign({}, process.env, {
    LANGUI_ROOT: root, LANGUI_DATA: dataPath, LANGUI_HTML: out,
    LANGUI_PORTRAIT_URI: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  })});
  if (built.status !== 0) { console.error(built.stdout.toString(), built.stderr.toString()); process.exit(1); }
  return out;
}

const task = (extra) => Object.assign({
  hidden: false, week: null, originalPlan: null, deadline: null, next: null, monthNotes: [], stages: null, shoot: null,
  initial: null, history: [], urgent: false, src: 'synthetic', handover: null, requirements: null, done: false,
  completed: null, project: null, category: null, events: []
}, extra);

const plain = build([
  task({id: 1, title: '合成长说明', month: '2026-11', dateText: '11月18日上午合成拍摄及素材截止；11月19日下午成片交付说明', note: LONG, plan: '2026-11-18', recordDay: '2026-11-18', sortDay: '2026-11-18', done: false}),
  task({id: 2, title: '合成短备注', month: '2026-11', dateText: '11月10日', note: SHORT, plan: '2026-11-10', recordDay: '2026-11-10', sortDay: '2026-11-10', done: true, completed: '2026-11-10'}),
  task({id: 3, title: '合成未完成', month: '2026-12', dateText: '12月2日', note: '还在做', plan: '2026-12-02', recordDay: '2026-12-02', sortDay: '2026-12-02', done: false})
], 'plain.html');

const labeled = build([
  task({id: 9, title: '合成有项目', month: '2026-11', dateText: '11月3日', note: '有项目', project: '合成项目甲', category: '合成分类乙', recordDay: '2026-11-03', sortDay: '2026-11-03', done: false})
], 'labeled.html');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-week-chrome-'));
  const browser = await puppeteer.launch({executablePath: chrome, headless: 'new', userDataDir: dir, args: ['--no-sandbox', '--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width: 1280, height: 900});
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  const open = async (file, q) => {
    await page.goto('file://' + file + q, {waitUntil: 'load'});
    await page.waitForFunction('window.__LG_READY');
  };
  const hero = () => page.$eval('.planner-hero h2', (el) => el.textContent);
  const weeks = () => page.$$eval('.week-picker a', (els) => els.map((a) => ({text: a.textContent, href: a.getAttribute('href'), current: a.getAttribute('aria-current')})));
  const monthValue = () => page.$eval('#weekMonthSelect', (el) => el.value);

  await open(plain, '?today=2026-12-04&view=home');
  assert.equal(await hero(), '11月 30日–12月 6日');
  assert.equal(await monthValue(), '2026-11');
  const homeWeeks = await weeks();
  const current = homeWeeks.find((w) => w.current === 'page');
  assert(current && current.text === '11月 30日–12月 6日' && current.href.includes('week=2026-11-30'));
  assert(homeWeeks.some((w) => w.href.includes('week=2026-11-02')));
  assert(!homeWeeks.some((w) => w.href.includes('week=2026-12-')));

  await page.select('#weekMonthSelect', '2026-12');
  await page.waitForFunction(() => {
    const sel = document.querySelector('#weekMonthSelect');
    return sel && sel.value === '2026-12' && location.search.includes('month=2026-12') && location.search.includes('week=2026-12-07');
  });
  assert.equal(await monthValue(), '2026-12');
  assert.equal(await hero(), '12月第一周');
  const decWeeks = await weeks();
  for (const day of ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']) {
    assert(decWeeks.some((w) => w.href.includes('week=' + day)), '缺少 ' + day);
  }
  assert(!decWeeks.some((w) => w.href.includes('week=2026-11-30')));
  assert(!decWeeks.some((w) => /11月/.test(w.text)));
  const crossing = decWeeks.find((w) => w.href.includes('week=2026-12-28'));
  assert.equal(crossing.text, '2026年12月 28日–2027年1月 3日');

  await open(plain, '?today=2026-12-04&month=2026-12&week=2026-11-30&view=home');
  assert.equal(await monthValue(), '2026-12');
  assert.equal(await hero(), '12月第一周');
  assert((await weeks()).every((w) => w.href.includes('week=2026-12-')));

  await page.select('#weekMonthSelect', '2026-11');
  await page.waitForFunction(() => location.search.includes('month=2026-11') && location.search.includes('week=2026-11-30'));
  assert.equal(await hero(), '11月 30日–12月 6日');
  assert.equal(await monthValue(), '2026-11');

  await open(plain, '?today=2026-12-04&month=2026-11&view=home');
  const note = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ledger-scroll tbody tr')].find((el) => el.children[1].textContent.includes('合成长说明'));
    const box = row.querySelector('[data-ledger-note]');
    const body = box.querySelector('.ledger-note-body');
    return {
      text: body.textContent,
      html: body.innerHTML,
      clamp: getComputedStyle(body).webkitLineClamp,
      maxHeight: getComputedStyle(body).maxHeight,
      height: body.clientHeight,
      width: body.clientWidth,
      label: box.querySelector('[data-ledger-note-toggle]').textContent
    };
  });
  assert(note.text.includes('TAIL_KEEP') && note.text.includes('<b>不是标签</b>'));
  assert(!note.html.includes('<b>'), '说明里的标签必须转义');
  assert.equal(note.clamp, '3');
  assert(note.maxHeight !== 'none' && note.height < 120, '长说明应被截断');
  assert(note.width > 200, '说明列不应被长日期挤成一条窄缝');
  assert.equal(note.label, '展开全文');
  const shortRow = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ledger-scroll tbody tr')].find((el) => el.children[1].textContent.includes('合成短备注'));
    return {text: row.children[2].textContent, toggle: !!row.querySelector('[data-ledger-note-toggle]')};
  });
  assert.equal(shortRow.text.trim(), SHORT);
  assert.equal(shortRow.toggle, false);

  await page.click('.ledger-note-toggle');
  const opened = await page.evaluate(() => {
    const box = document.querySelector('[data-ledger-note]');
    const body = box.querySelector('.ledger-note-body');
    return {open: box.classList.contains('is-open'), label: box.querySelector('[data-ledger-note-toggle]').textContent, text: body.textContent, height: body.clientHeight, maxHeight: getComputedStyle(body).maxHeight};
  });
  assert(opened.open && opened.label === '收起' && opened.text.includes('TAIL_KEEP'));
  assert(opened.maxHeight === 'none' && opened.height > note.height + 40, '展开后应看到全文');

  await page.click('.ledger-note-body');
  const closed = await page.evaluate(() => {
    const box = document.querySelector('[data-ledger-note]');
    return {open: box.classList.contains('is-open'), label: box.querySelector('[data-ledger-note-toggle]').textContent};
  });
  assert(!closed.open && closed.label === '展开全文');

  const statusLabels = await page.$$eval('select[name=status] option', (els) => els.map((el) => el.textContent));
  assert.deepEqual(statusLabels, ['全部进度', '已完成', '未标完成']);
  assert.equal(await page.$('select[name=project]'), null);
  assert.equal(await page.$('select[name=category]'), null);

  await page.select('select[name=status]', 'done');
  await page.click('#ledgerFilter button');
  await page.waitForFunction(() => location.search.includes('status=done'));
  const filtered = await page.evaluate(() => [...document.querySelectorAll('.ledger-scroll tbody tr')].map((tr) => tr.children[1].textContent));
  assert(filtered.some((t) => t.includes('合成短备注')));
  assert(!filtered.some((t) => t.includes('合成长说明')));

  await open(labeled, '?today=2026-12-04&month=2026-11&view=home');
  const projectLabels = await page.$$eval('select[name=project] option', (els) => els.map((el) => el.textContent));
  const categoryLabels = await page.$$eval('select[name=category] option', (els) => els.map((el) => el.textContent));
  assert.deepEqual(projectLabels, ['全部项目', '合成项目甲']);
  assert.deepEqual(categoryLabels, ['全部分类', '合成分类乙']);

  await page.setViewport({width: 390, height: 844});
  await open(plain, '?today=2026-12-04&view=home');
  await page.select('#weekMonthSelect', '2026-12');
  await page.waitForFunction(() => document.querySelector('#weekMonthSelect').value === '2026-12');
  assert.equal(await hero(), '12月第一周');
  const mobileWeeks = await weeks();
  assert(mobileWeeks.filter((w) => w.href.includes('week=2026-12-')).length === 4);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('✓ 跨月周可进入 12 月；说明默认截断且全文还在；进度只剩完成状态；空的项目和分类已隐藏');
})().catch((err) => { console.error(err); process.exit(1); });
