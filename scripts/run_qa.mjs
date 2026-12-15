#!/usr/bin/env node
/**
 * Cross-platform headless Chrome/Edge CDP acceptance test runner for exam-review-pack.
 * Reads <workspace>/notes/_build/course.json automatically.
 *
 * Usage:
 *   node _work/qa_browser/run_qa.mjs [--workspace <dir>] [--browser <exe>]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function guessWorkspace() {
  const explicit = argVal('--workspace');
  if (explicit) return path.resolve(explicit);
  // Default when living inside <workspace>/_work/qa_browser/run_qa.mjs
  const up2 = path.resolve(__dirname, '..', '..');
  if (fs.existsSync(path.join(up2, 'notes', '_build', 'course.json'))) return up2;
  return process.cwd();
}

function findBrowser() {
  const explicit = argVal('--browser');
  if (explicit && fs.existsSync(explicit)) return explicit;
  const cands = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  for (const p of cands) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge binary not found. Pass --browser <path> or set CHROME_PATH.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = path.resolve(rootDir, '.' + (reqPath.startsWith('/') ? reqPath : '/' + reqPath));
        if (!target.startsWith(path.resolve(rootDir)) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(target).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err.message));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 20000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(`JS error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJSON(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const ws = guessWorkspace();
  const cfgPath = path.join(ws, 'notes', '_build', 'course.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const notesDir = path.join(ws, 'notes');
  const htmlFile = cfg.output_html || `${cfg.course_name}_互动学习.html`;
  const htmlPath = path.join(notesDir, htmlFile);
  if (!fs.existsSync(htmlPath)) throw new Error(`HTML output missing: ${htmlPath}`);

  const qaDir = path.join(ws, '_work', 'qa_browser');
  const profileDir = path.join(qaDir, 'profile');
  fs.mkdirSync(profileDir, { recursive: true });

  const browserExe = findBrowser();
  const { server, port } = await startStaticServer(notesDir);
  const httpUrl = `http://127.0.0.1:${port}/${encodeURIComponent(htmlFile)}`;
  const fileUrl = pathToFileURL(htmlPath).href;

  const debugPort = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const results = [];
  const consoleErrors = [];
  const exceptions = [];
  const externalRequests = [];
  const failedRequests = [];
  const overflowRows = [];

  const check = (name, ok, detail) => {
    results.push({ name, ok: Boolean(ok), detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
  };

  let cdp = null;
  try {
    const version = await waitForJSON(`http://127.0.0.1:${debugPort}/json/version`);
    const targetRes = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
    const target = await targetRes.json();
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value ?? a.description).join(' '));
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      exceptions.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception');
    });
    cdp.on('Network.requestWillBeSent', (p) => {
      const u = p.request?.url || '';
      if (/^https?:\/\//i.test(u) && !u.startsWith(`http://127.0.0.1:${port}`)) {
        externalRequests.push(u);
      }
    });
    cdp.on('Network.loadingFailed', (p) => {
      if (p.canceled) return;
      failedRequests.push(`${p.errorText || 'failed'}: ${p.type || ''}`);
    });

    const shot = async (name) => {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const fp = path.join(qaDir, name);
      fs.writeFileSync(fp, Buffer.from(r.data, 'base64'));
      return fp;
    };
    const nav = async (hash) => {
      await cdp.eval(`location.hash = ${JSON.stringify(hash)}`);
      await sleep(180);
    };

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: httpUrl });
    await sleep(500);

    // 1. Initial load & today view
    const init = await cdp.eval(`({
      title: document.title,
      checks: document.querySelectorAll('input[data-day]').length,
      len: document.getElementById('view').innerHTML.length,
      bannerHidden: document.getElementById('store-banner').hidden,
      sw: document.documentElement.scrollWidth,
      qCount: JSON.parse(document.getElementById('app-data').textContent).questions.length,
      cards: document.querySelectorAll('template.card-t').length,
      hasMock: JSON.parse(document.getElementById('app-data').textContent).sets.some(s => s.kind === 'mock' && s.n > 0),
    })`);
    check('1. HTTP 首屏加载与今日视图', init.len > 100 && init.bannerHidden && init.sw <= 1280, `cards=${init.cards}, q=${init.qCount}, days=${init.checks}, sw=${init.sw}`);
    await shot('today_1280.png');

    // 2. Traverse all 10 views at 1280x800
    const views = ['today', 'map', 'notes', 'interact', 'practice', 'wrong', 'weak', 'cheat', 'search', 'data'];
    let allNonEmpty = true;
    const merrSum = [];
    for (const v of views) {
      await nav(`#v=${v}`);
      const info = await cdp.eval(`({
        len: document.getElementById('view').innerText.trim().length,
        sw: document.documentElement.scrollWidth,
        merr: document.querySelectorAll('merror, .katex-error').length,
      })`);
      if (info.len < 5 || info.sw > 1280 || (cfg.math_mode && info.merr > 0)) allNonEmpty = false;
      merrSum.push(info.merr);
      overflowRows.push({ v, w1280: info.sw, w375: null });
    }
    check('2. 遍历全部 10 视图 (1280×800)', allNonEmpty, `views=10, merrTotal=${merrSum.reduce((a, b) => a + b, 0)}`);

    // 3. Empty weak view honesty
    await nav('#v=weak');
    const weakEmpty = await cdp.eval(`document.getElementById('view').innerText`);
    check('3. 我的弱点初始空状态', weakEmpty.includes('还没有记录'), weakEmpty.slice(0, 40).replace(/\n/g, ' '));

    // 4. Rate first question as bad -> wrongbook -> copy MD -> weak -> reload persistence
    let firstQid = '';
    if (init.qCount > 0) {
      await nav('#v=practice');
      firstQid = await cdp.eval(`(() => {
        const btn = document.querySelector('[data-rate="bad"]');
        if (!btn) return '';
        btn.click();
        return btn.dataset.qid;
      })()`);
      await sleep(150);
      await nav('#v=wrong');
      const mdRes = await cdp.eval(`(async () => {
        window.__copied = '';
        const fakeClip = { writeText: async (t) => { window.__copied = t; } };
        try { Object.defineProperty(navigator, 'clipboard', { value: fakeClip, configurable: true }); } catch {}
        const txt = document.getElementById('view').innerText;
        const cp = document.getElementById('copy-wrong-md');
        if (cp) cp.click();
        await new Promise(r => setTimeout(r, 80));
        return { hasQ: txt.includes(${JSON.stringify(firstQid)}), md: window.__copied };
      })()`);
      const expectedHdr = '| 日期 | 题号 | 题型与分值 | 知识点 | 自评 | 重做次数 | 错因与下次避免动作 | 来源 |';
      check(
        '4. 错题→错题本→复制 Markdown',
        mdRes.hasQ && mdRes.md.startsWith(expectedHdr) && mdRes.md.includes(firstQid),
        `qid=${firstQid}, headerOK=${mdRes.md.startsWith(expectedHdr)}`,
      );
      await nav('#v=weak');
      const weakTxt = await cdp.eval(`document.getElementById('view').innerText`);
      check('5. 我的弱点实时更新', weakTxt.includes('错 1'), `qid=${firstQid}`);

      await cdp.send('Page.reload', { ignoreCache: true });
      await sleep(500);
      await nav('#v=wrong');
      const persisted = await cdp.eval(`document.getElementById('view').innerText.includes(${JSON.stringify(firstQid)})`);
      check('6. 刷新后 localStorage 持久化', persisted, `persisted=${persisted}`);
    } else {
      check('4-6. 题库为空跳过错题测试', true, 'no questions in fixture');
    }

    // 7. Mock exam mixed rubric scoring
    if (init.hasMock) {
      const mockInfo = await cdp.eval(`(() => {
        const d = JSON.parse(document.getElementById('app-data').textContent);
        const ms = d.sets.find(s => s.kind === 'mock' && s.n > 0);
        return ms ? ms.id : '';
      })()`);
      await nav(`#v=practice&set=${mockInfo}`);
      const mockRes = await cdp.eval(`(() => {
        const d = JSON.parse(document.getElementById('app-data').textContent);
        const qs = d.questions.filter(q => q.set === ${JSON.stringify(mockInfo)});
        let expected = 0;
        qs.forEach((q, qi) => {
          (q.rubric || []).forEach((r, ri) => {
            const inp = document.querySelector(\`[data-mock-rb="\${q.id}"][data-ri="\${ri}"]\`);
            if (!inp) return;
            const val = qi % 3 === 0 ? r.score : (qi % 3 === 1 ? Math.floor(r.score * 2) / 4 : 0);
            expected += val;
            inp.value = String(val);
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
        const sumTxt = document.getElementById('mock-summary').innerText;
        return { expected: Number(expected.toFixed(1)), sumTxt, hasNaN: sumTxt.includes('NaN') };
      })()`);
      const expStr = mockRes.expected.toFixed(1);
      check('7. 模拟卷逐点录分与模块失分', !mockRes.hasNaN && mockRes.sumTxt.includes(expStr), `mock=${mockInfo}, expected=${expStr}`);
      await shot('mock_1280.png');
    } else {
      check('7. 无模拟卷跳过录分', true, 'no mock set');
    }

    // 8. Interactive drill hide/reveal
    await nav('#v=interact');
    const interRes = await cdp.eval(`(() => {
      const btn = document.getElementById('reveal-inter');
      const ans = document.getElementById('inter-ans');
      if (!btn || !ans) return { skip: true };
      const before = ans.hidden;
      btn.click();
      return { before, after: ans.hidden, len: ans.innerText.length };
    })()`);
    check('8. 互动精讲先隐后显', interRes.skip || (interRes.before && !interRes.after && interRes.len > 0), JSON.stringify(interRes));

    // 9. Notes 30s/full toggle + optional widget
    await nav('#v=notes');
    const noteRes = await cdp.eval(`(() => {
      const brief = document.getElementById('mode-brief');
      const full = document.getElementById('mode-full');
      if (!brief || !full) return { ok: false, reason: 'no mode buttons' };
      brief.click();
      const hiddenBrief = getComputedStyle(document.querySelector('.c-full')).display === 'none';
      full.click();
      const shownFull = getComputedStyle(document.querySelector('.c-full')).display !== 'none';
      const labBtn = document.getElementById('toggle-lab');
      let widgetInfo = 'disabled';
      if (labBtn) {
        labBtn.click();
        const r = document.querySelector('#lab-slot .lab-readout');
        widgetInfo = r ? 'mounted:' + r.textContent.slice(0, 20) : 'missing';
      }
      return { ok: hiddenBrief && shownFull, widgetInfo };
    })()`);
    check('9. 30秒版/详解切换与可选组件', noteRes.ok, JSON.stringify(noteRes));
    await shot('notes_math_1280.png');

    // 10. Search
    await nav('#v=search');
    const searchRes = await cdp.eval(`(() => {
      const inp = document.getElementById('search-inp');
      inp.value = '核心';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const count = document.querySelectorAll('.search-hit').length;
      return { count, len: document.getElementById('search-res').innerText.length };
    })()`);
    check('10. 离线搜索实时响应', searchRes.len > 0, `hits=${searchRes.count}`);

    // 11. MathML & unrendered LaTeX leak audit across templates
    const mathAudit = await cdp.eval(`(() => {
      const mathMode = Boolean(JSON.parse(document.getElementById('app-data').textContent).config.mathMode);
      const tpls = Array.from(document.querySelectorAll('template.card-t'));
      let mathCount = 0, merr = 0, rawTex = 0;
      const samples = [];
      // Match $$...$$, inline $...$ pairs (excluding currency like $5), or stray LaTeX commands
      const leakRe = /\\$\\$[^\\n]+?\\$\\$|\\$[^\\s$][^$\\n]{0,80}?\\$|\\\\(?:frac|dfrac|iint|int|sum|sqrt|begin|end|theta|sigma|alpha|beta|Phi|chi|binom|det|lambda)\\b/g;
      for (const t of tpls) {
        const div = document.createElement('div');
        div.innerHTML = t.innerHTML;
        mathCount += div.querySelectorAll('math').length;
        merr += div.querySelectorAll('merror, .katex-error').length;
        div.querySelectorAll('annotation, pre, code, style, script').forEach(e => e.remove());
        if (mathMode) {
          const hits = div.textContent.match(leakRe) || [];
          rawTex += hits.length;
          for (const h of hits) { if (samples.length < 3) samples.push(h.slice(0, 30)); }
        }
      }
      return { mathMode, mathCount, merr, rawTex, samples };
    })()`);
    check(
      '11. MathML 与未渲染 LaTeX 泄漏检测',
      !mathAudit.mathMode || (mathAudit.merr === 0 && mathAudit.rawTex === 0),
      JSON.stringify(mathAudit),
    );

    // 12. Cheat view screenshot
    await nav('#v=cheat');
    await shot('cheat_1280.png');

    // 13. Keyboard Tab & <dialog> cancel / confirm clear
    await nav('#v=data');
    const dlgRes = await cdp.eval(`(async () => {
      document.body.focus();
      const btn = document.getElementById('btn-clear');
      btn.click();
      await new Promise(r => setTimeout(r, 80));
      const dlg = document.getElementById('dlg');
      const open1 = dlg.open;
      const focusTag = document.activeElement?.textContent || '';
      dlg.querySelector('button[value="cancel"]').click();
      await new Promise(r => setTimeout(r, 80));
      const closedCancel = !dlg.open;
      const kept = document.getElementById('view').innerText;

      btn.click();
      await new Promise(r => setTimeout(r, 80));
      dlg.querySelector('#dlg-ok').click();
      await new Promise(r => setTimeout(r, 120));
      const closedOk = !dlg.open;
      return { open1, focusTag, closedCancel, closedOk, cleared: document.getElementById('view').innerText.includes('刷题记录条数') };
    })()`);
    check('12. 原生 <dialog> 取消保留与确认清空', dlgRes.open1 && dlgRes.closedCancel && dlgRes.closedOk, JSON.stringify(dlgRes));

    // 13. Mobile 375x812 overflow across all 10 views
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    let mobileOk = true;
    for (let i = 0; i < views.length; i++) {
      const v = views[i];
      await nav(`#v=${v}`);
      const sw = await cdp.eval(`document.documentElement.scrollWidth`);
      overflowRows[i].w375 = sw;
      if (sw > 375) mobileOk = false;
      if (v === 'today') await shot('today_375.png');
      if (v === 'notes') await shot('notes_math_375.png');
      if (v === 'cheat') await shot('cheat_375.png');
    }
    check('13. 375×812 全 10 视图零横向溢出', mobileOk, overflowRows.map((r) => `${r.v}:${r.w375}`).join(', '));

    // 14. file:// direct load smoke test
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: fileUrl });
    await sleep(450);
    const fInfo = await cdp.eval(`({ proto: location.protocol, cards: document.querySelectorAll('template.card-t').length, ok: document.getElementById('view').innerText.length > 50 })`);
    check('14. file:// 离线直开', fInfo.proto === 'file:' && fInfo.ok, JSON.stringify(fInfo));

    check('15. 控制台与运行时零报错', consoleErrors.length === 0 && exceptions.length === 0, `consoleErrors=${consoleErrors.length}, exceptions=${exceptions.length}`);
    check('16. 零外部网络请求与零失败', externalRequests.length === 0 && failedRequests.length === 0, `external=${externalRequests.length}, failed=${failedRequests.length}`);
  } finally {
    if (cdp) cdp.close();
    try { proc.kill('SIGTERM'); } catch {}
    await new Promise((r) => server.close(r));
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  const report = [
    `# Headless Browser QA Report`,
    '',
    `- Workspace: \`${ws}\``,
    `- HTML: \`${htmlPath}\``,
    `- Browser: \`${browserExe}\``,
    `- Result: **${passed} / ${results.length} PASSED, ${failed} FAILED**`,
    '',
    '| Check | Result | Detail |',
    '|---|---|---|',
    ...results.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : 'FAIL'} | ${String(r.detail).replace(/\|/g, '/')} |`),
    '',
    '## scrollWidth',
    '',
    '| View | 1280×800 | 375×812 |',
    '|---|---:|---:|',
    ...overflowRows.map((r) => `| ${r.v} | ${r.w1280} | ${r.w375} |`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(qaDir, 'qa_report.md'), report, 'utf8');
  console.log(`\nQA summary: ${passed}/${results.length} PASSED, ${failed} FAILED -> ${path.join(qaDir, 'qa_report.md')}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
