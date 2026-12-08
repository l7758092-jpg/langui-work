// 合成数据：同一 taskId、同一天多条进展收成一行。分组键是任务编号 + 事件日，不看 month。
// 另打开仓库里的 index.html，核对精达报告《你，改变了我》在 2026-12-01 的三条进展。
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');
const assert = require('assert');

const puppeteerPath = process.env.PUPPETEER_CORE
  || (() => { try { return require.resolve('puppeteer-core'); } catch (e) { return '/tmp/lg-test/node_modules/puppeteer-core'; } })();
const puppeteer = require(puppeteerPath);
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
assert(chrome, '找不到 Chrome');

const srcDir = __dirname;
const repoIndex = path.join(srcDir, '..', '..', 'index.html');

function build(tasks){
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-ledger-'));
  fs.mkdirSync(path.join(root, 'restore', 'src'), {recursive: true});
  fs.mkdirSync(path.join(root, 'build'), {recursive: true});
  for (const file of ['app.js', 'app.html', 'build.py']) fs.copyFileSync(path.join(srcDir, file), path.join(root, 'restore', 'src', file));
  const dataPath = path.join(root, 'build', 'data.json');
  fs.writeFileSync(dataPath, JSON.stringify({version: 'synthetic', tasks, social: [], platforms: []}));
  const out = path.join(root, 'ledger.html');
  const built = spawnSync('python3', [path.join(srcDir, 'build.py')], {env: Object.assign({}, process.env, {
    LANGUI_ROOT: root, LANGUI_DATA: dataPath, LANGUI_HTML: out,
    LANGUI_PORTRAIT_URI: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  })});
  if (built.status !== 0) { console.error(built.stdout.toString(), built.stderr.toString()); process.exit(1); }
  return out;
}

const task = (extra) => Object.assign({
  hidden: false, week: '2026-11-30', originalPlan: null, deadline: null, next: null, monthNotes: [],
  stages: null, shoot: null, initial: null, history: [], urgent: false, src: 'synthetic', handover: null,
  requirements: null, done: false, completed: null, project: null, category: null, events: []
}, extra);

const pageFile = build([
  task({
    id: 20260143, title: '合成精达同日', month: '2026-11', project: '合成项目',
    dateText: '12月1日下午', note: '归档说明不应拆行', plan: '2026-12-03',
    events: [
      {seq: 1, day: '2026-12-01', text: '安排一条', done: false},
      {seq: 2, day: '2026-12-01', text: '下午开始一条', done: false},
      {seq: 3, day: '2026-12-01', text: '剪到一条', done: false},
      {seq: 4, day: '2026-12-02', text: '次日一条', done: false}
    ]
  }),
  task({
    id: 20260144, title: '合成另一任务', month: '2026-12', project: '合成项目',
    dateText: '12月1日', note: '另一任务', plan: '2026-12-01',
    events: [{seq: 5, day: '2026-12-01', text: '别的任务同日', done: false}]
  }),
  task({
    id: 20260190, title: '合成每周周会', month: '2026-12', dateText: '12月8日', note: '上午周会',
    plan: '2026-12-08', week: '2026-12-07'
  }),
  task({
    id: 20260191, title: '合成餐会影片', month: '2026-12', dateText: '12月8日', note: '餐会成片',
    plan: '2026-12-08', week: '2026-12-07'
  })
]);

function rowsNamed(title){
  return [...document.querySelectorAll('.ledger-scroll tbody tr')].filter((tr) => tr.children[1].textContent.includes(title)).map((tr) => ({
    date: tr.children[0].textContent.trim(),
    titles: tr.children[1].textContent.split(title).length - 1,
    label: (tr.children[1].textContent.match(/当天 \d+ 条进展/) || [''])[0],
    items: [...tr.querySelectorAll('.ledger-progress-list li')].map((li) => li.textContent),
    note: tr.children[2].textContent
  }));
}

(async () => {
  const html = fs.readFileSync(repoIndex, 'utf8');
  for (const snippet of [
    'function groupLedgerEntries(list)',
    "e.row.id + '|' + ledgerDayToken(e)",
    "当天 ' + noteCount + ' 条进展",
    'function isMeetingTask(row)',
    '.planner-meeting{',
    '.ledger-progress-list{'
  ]) assert(html.includes(snippet), '发布页缺展示逻辑：' + snippet);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-ledger-chrome-'));
  const browser = await puppeteer.launch({executablePath: chrome, headless: 'new', userDataDir: dir, args: ['--no-sandbox', '--disable-dev-shm-usage']});
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  await page.setViewport({width: 1280, height: 900});
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  const open = async (file, q) => {
    await page.goto('file://' + file + q, {waitUntil: 'load'});
    await page.waitForFunction('window.__LG_READY');
  };

  await open(pageFile, '?today=2026-12-08&month=2026-12&view=home');
  const december = await page.evaluate(rowsNamed, '合成精达同日');
  const dec1 = december.filter((row) => row.date === '2026-12-01');
  assert.equal(dec1.length, 1, '任务 month 在 11 月、事件在 12 月 1 日，仍应并成一行');
  assert.equal(dec1[0].titles, 1);
  assert.equal(dec1[0].label, '当天 3 条进展');
  assert.deepEqual(dec1[0].items, ['安排一条', '下午开始一条', '剪到一条']);
  assert(!dec1[0].note.includes('归档说明不应拆行'), '归档说明不在 12 月事件里，不应混进这一行');
  const dec2 = december.filter((row) => row.date === '2026-12-02');
  assert.equal(dec2.length, 1);
  assert.equal(dec2[0].label, '');
  assert.deepEqual(dec2[0].items, []);
  assert(dec2[0].note.includes('次日一条'));
  const other = await page.evaluate(rowsNamed, '合成另一任务');
  assert.equal(other.filter((row) => row.date === '2026-12-01').length, 1);
  assert(!dec1[0].note.includes('别的任务同日'));

  await open(pageFile, '?today=2026-12-08&project=' + encodeURIComponent('合成项目') + '&view=home');
  const crossed = await page.evaluate(rowsNamed, '合成精达同日');
  const sameDay = crossed.filter((row) => row.date === '2026-12-01' || row.date.includes('12月1日'));
  assert.equal(sameDay.length, 1, 'month 不同也不能把同一任务同一天拆开');
  assert.equal(sameDay[0].titles, 1);
  assert(sameDay[0].items.includes('安排一条') && sameDay[0].items.includes('下午开始一条') && sameDay[0].items.includes('剪到一条'));
  assert(sameDay[0].note.includes('归档说明不应拆行'));
  assert.equal(sameDay[0].label, '当天 4 条进展');

  await open(pageFile, '?today=2026-12-08&week=2026-12-07&view=home');
  const tags = await page.evaluate(() => {
    const card = (title) => {
      const el = [...document.querySelectorAll('.planner-card')].find((c) => c.querySelector('h4')?.textContent === title);
      return el ? el.querySelector('.planner-card-top').innerText : '';
    };
    return {meet: card('合成每周周会'), banquet: card('合成餐会影片')};
  });
  assert(tags.meet.includes('会议'), '周会应标会议');
  assert(!tags.banquet.includes('会议'), '餐会不是开会类');

  await open(repoIndex, '?today=2026-12-08&month=2026-12&view=home');
  const jingda = await page.evaluate(() => {
    const task = window.__LG_DATA__.tasks.find((t) => t.id === 20260143);
    const title = '精达报告《你，改变了我》';
    const events = (task.events || []).filter((e) => String(e.day || '').startsWith('2026-12'));
    const byDay = {};
    events.forEach((e) => { (byDay[e.day] = byDay[e.day] || []).push(e); });
    byDay['2026-12-01'].sort((a, b) => a.seq - b.seq);
    const all = [...document.querySelectorAll('.ledger-scroll tbody tr')];
    const rows = all.filter((tr) => tr.children[1].textContent.includes(title));
    const dec1rows = rows.filter((tr) => tr.children[0].textContent.trim() === '2026-12-01');
    const items = dec1rows.length ? [...dec1rows[0].querySelectorAll('.ledger-progress-list li')].map((li) => li.textContent) : [];
    const expected = byDay['2026-12-01'].map((e) => String(e.text || '').trim());
    const other = all.some((tr) => tr.children[0].textContent.trim() === '2026-12-01' && tr.children[1].textContent.includes('香港餐会音乐影片') && !tr.children[1].textContent.includes(title));
    const days = Object.keys(byDay).sort();
    const rowDays = rows.map((tr) => tr.children[0].textContent.trim()).filter((d) => d.startsWith('2026-12')).sort();
    return {
      month: task.month,
      title: task.title,
      dec1Events: expected.length,
      dec1Rows: dec1rows.length,
      titleCount: dec1rows.length ? dec1rows[0].children[1].textContent.split(title).length - 1 : 0,
      label: dec1rows.length ? ((dec1rows[0].children[1].textContent.match(/当天 \d+ 条进展/) || [''])[0]) : '',
      textsMatch: items.length === expected.length && expected.every((text, i) => items[i] === text),
      otherTaskSeparate: !dec1rows.some((tr) => tr.children[1].textContent.includes('香港餐会音乐影片')) && other,
      days: days.join(','),
      rowDays: rowDays.join(',')
    };
  });
  assert.equal(jingda.title, '精达报告《你，改变了我》');
  assert.equal(jingda.month, '2026-11');
  assert.equal(jingda.dec1Events, 3);
  assert.equal(jingda.dec1Rows, 1);
  assert.equal(jingda.titleCount, 1);
  assert.equal(jingda.label, '当天 3 条进展');
  assert.equal(jingda.textsMatch, true);
  assert.equal(jingda.otherTaskSeparate, true);
  assert.equal(jingda.days, jingda.rowDays);

  const meet = await page.evaluate(() => {
    const row = window.__LG_DATA__.tasks.find((t) => /周会|开会/.test(t.title || '') && !/餐会|音乐会|闭营会/.test(t.title || ''));
    return row ? {title: row.title, plan: row.plan || ''} : null;
  });
  assert(meet && meet.plan, '发布页数据里应有开会类任务');
  const week = await page.evaluate((day) => {
    const shift = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const monday = shift(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
    return monday;
  }, meet.plan);
  await open(repoIndex, '?today=2026-12-08&week=' + week + '&view=home');
  const meetTag = await page.evaluate((title) => {
    const card = [...document.querySelectorAll('.planner-card')].find((c) => c.querySelector('h4')?.textContent === title);
    return card ? card.querySelector('.planner-card-top').innerText : '';
  }, meet.title);
  assert(meetTag.includes('会议'), '发布页上的开会类任务应标会议');

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('✓ 同一任务同一天并成一行；精达 12 月 1 日三条进展在一行；会议标签还在');
})().catch((err) => { console.error(err); process.exit(1); });
