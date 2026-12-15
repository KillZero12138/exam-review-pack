/* app-1.js — 核心状态、偏好、路由、弹窗、复制回退、术语表与番茄微专注 */

const DATA = JSON.parse(document.getElementById('app-data').textContent);
const CFG = DATA.config || {};
const STORE_KEY = CFG.storageKey || 'exam-review-state-v1';
const THEME_KEY = CFG.themeKey || 'exam-review-color-scheme';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayDiff(a, b) {
  const t1 = Date.parse(a + 'T00:00:00');
  const t2 = Date.parse(b + 'T00:00:00');
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.round((t2 - t1) / 86400000);
}

// ---- 安全存储（localStorage 不可用时平滑退回内存并在顶部显示提示条） ----
const mem = {};
let storageOK = (() => {
  try {
    const k = STORE_KEY + '-probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch (e) {
    return false;
  }
})();

const store = {
  get(k = STORE_KEY) {
    if (!storageOK) return k in mem ? mem[k] : null;
    try { return localStorage.getItem(k); } catch (e) { storageOK = false; return k in mem ? mem[k] : null; }
  },
  set(v, k = STORE_KEY) {
    mem[k] = v;
    if (!storageOK) return;
    try { localStorage.setItem(k, v); } catch (e) { storageOK = false; }
  },
  del(k = STORE_KEY) {
    delete mem[k];
    if (!storageOK) return;
    try { localStorage.removeItem(k); } catch (e) { storageOK = false; }
  },
};

function freshState() {
  return {
    v: 1,
    start: todayISO(),
    checks: {},       // "day-1": true
    prefs: {
      font: 'md',     // md | lg | xl
      cites: 'show',  // show | hide
      focus: true,    // 默认专注模式（一次一张卡片）
      cardMode: 'full', // brief | full
    },
    attempts: {},     // qid -> { status: 'ok'|'mid'|'bad', count, ts, choice, lastMode }
    wrong: {},        // qid -> { qid, status, reason, ts, redoCount, resolved }
    mockScores: {},   // "MOCK1" -> { qid: { rubricIdx: num } }
    interDone: {},    // interId -> 'ok' | 'bad'
    daily: {},        // "YYYY-MM-DD": number
  };
}

function sanitizeState(raw) {
  const f = freshState();
  if (!raw || typeof raw !== 'object') return f;
  if (typeof raw.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.start)) f.start = raw.start;
  if (raw.checks && typeof raw.checks === 'object') f.checks = { ...raw.checks };
  if (raw.prefs && typeof raw.prefs === 'object') {
    if (['md', 'lg', 'xl'].includes(raw.prefs.font)) f.prefs.font = raw.prefs.font;
    if (['show', 'hide'].includes(raw.prefs.cites)) f.prefs.cites = raw.prefs.cites;
    if (typeof raw.prefs.focus === 'boolean') f.prefs.focus = raw.prefs.focus;
    if (['brief', 'full'].includes(raw.prefs.cardMode)) f.prefs.cardMode = raw.prefs.cardMode;
  }
  if (raw.attempts && typeof raw.attempts === 'object') f.attempts = { ...raw.attempts };
  if (raw.wrong && typeof raw.wrong === 'object') f.wrong = { ...raw.wrong };
  if (raw.mockScores && typeof raw.mockScores === 'object') f.mockScores = { ...raw.mockScores };
  if (raw.interDone && typeof raw.interDone === 'object') f.interDone = { ...raw.interDone };
  if (raw.daily && typeof raw.daily === 'object') f.daily = { ...raw.daily };
  return f;
}

let S = (() => {
  try {
    const raw = store.get();
    return raw ? sanitizeState(JSON.parse(raw)) : freshState();
  } catch (e) {
    return freshState();
  }
})();

function updateStoreBanner() {
  const b = $('#store-banner');
  if (!b) return;
  if (!storageOK) {
    b.hidden = false;
    b.textContent = '提示：当前浏览器限制了本地存储（localStorage 不可用）。本次学习记录暂存在内存中，关闭页面会丢失；建议在「数据」页及时导出 JSON 备份。';
  } else {
    b.hidden = true;
  }
}

function save() {
  store.set(JSON.stringify(S));
  updateStoreBanner();
}

// ---- 主题管理（三态：system / light / dark；严格映射 <meta name="color-scheme">） ----
function currentThemeSetting() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch (e) {
    if (mem[THEME_KEY] === 'light' || mem[THEME_KEY] === 'dark') return mem[THEME_KEY];
  }
  return 'system';
}

function applyTheme(mode) {
  const meta = $('meta[name="color-scheme"]');
  if (mode === 'light' || mode === 'dark') {
    store.set(mode, THEME_KEY);
    if (meta) meta.content = mode;
    document.documentElement.dataset.theme = mode;
  } else {
    store.del(THEME_KEY);
    if (meta) meta.content = 'light dark';
    delete document.documentElement.dataset.theme;
  }
}

function applyPrefs() {
  document.documentElement.dataset.font = S.prefs.font;
  document.documentElement.dataset.cites = S.prefs.cites;
  applyTheme(currentThemeSetting());
}

window.addEventListener('storage', (e) => {
  if (e.key === THEME_KEY) {
    applyTheme(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system');
    renderPrefsPop();
  }
  if (e.key === STORE_KEY && e.newValue) {
    try { S = sanitizeState(JSON.parse(e.newValue)); applyPrefs(); } catch (_) {}
  }
});

// ---- 提示消息与集中播报 ----
let toastTimer = null;
function showToast(msg) {
  const el = $('#toast');
  const live = $('#live');
  if (el) {
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }
  if (live) live.textContent = msg;
}

// ---- 离线安全剪贴板复制（file:// 下 navigator.clipboard 可能受限，自动回退 execCommand） ----
let lastCopyMsg = '';
const copyTimers = new WeakMap();

function legacyCopy(text) {
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try { return document.execCommand('copy'); } catch (e) { return false; } finally { field.remove(); }
}

async function copyTextWithFeedback(button, text) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    } else {
      ok = legacyCopy(text);
    }
  } catch (e) {
    ok = legacyCopy(text);
  }
  const tip = button.nextElementSibling;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let msg = ok ? '已复制' : '复制失败，请手动选中复制';
  if (msg === lastCopyMsg) msg += '\u00A0'; // 避免 VoiceOver 跳过重复消息
  lastCopyMsg = msg;
  if (tip) {
    tip.textContent = '';
    requestAnimationFrame(() => { tip.textContent = msg; });
  }
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    if (tip) tip.textContent = '';
  }, 2400));
}

// ---- 原生模态 <dialog> 确认框（关闭后立即清空 returnValue） ----
function confirmModal(title, message, okLabel = '确认') {
  const dlg = $('#dlg');
  if (!dlg || typeof dlg.showModal !== 'function') {
    return Promise.resolve(window.confirm(`${title}\n${message}`));
  }
  $('#dlg-title').textContent = title;
  $('#dlg-body').innerHTML = `<p>${esc(message)}</p>`;
  $('#dlg-ok').textContent = okLabel;
  return new Promise((resolve) => {
    const onClose = () => {
      const val = dlg.returnValue;
      dlg.returnValue = ''; // 防止 Esc 关闭时残留上一次的 returnValue
      dlg.removeEventListener('close', onClose);
      resolve(val === 'ok');
    };
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  });
}

// ---- 零基础高频术语表（popover="auto"） ----
const GLOSSARY = Array.isArray(CFG.glossary) ? CFG.glossary : [];

function renderTermsPop() {
  const el = $('#term-pop');
  if (!el) return;
  const body = GLOSSARY.length
    ? GLOSSARY.map(([t, d]) => `<div class="term-item"><strong>${esc(t)}</strong><p>${esc(d)}</p></div>`).join('')
    : '<p class="muted" style="margin:0">暂未配置术语表。可在 <code>notes/_build/course.json</code> 的 <code>glossary</code> 字段补充。</p>';
  el.innerHTML = `<div class="pop-head"><strong>零基础术语速懂</strong><button type="button" class="btn btn-sm" popovertarget="term-pop" popovertargetaction="hide">关闭</button></div>
    <p class="muted" style="margin:0 0 0.5rem">遇到抽象词先瞄一眼大白话解释，不用死背。</p>
    ${body}`;
}

// ---- 番茄微专注计时器（10 / 15 / 25 分钟可选，适合注意力短切换） ----
const pomo = { secs: 15 * 60, left: 15 * 60, timer: null, running: false };
function fmtTime(s) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function updatePomoUI() {
  const badge = $('#pomo-badge');
  if (badge) badge.textContent = pomo.running ? fmtTime(pomo.left) : '专注';
  const t = $('#pomo-display');
  if (t) t.textContent = fmtTime(pomo.left);
  const btn = $('#pomo-toggle');
  if (btn) btn.textContent = pomo.running ? '暂停' : '开始专注';
}
function renderPomoPop() {
  const el = $('#pomodoro-pop');
  if (!el) return;
  el.innerHTML = `<div class="pop-head"><strong>番茄微专注</strong><button type="button" class="btn btn-sm" popovertarget="pomodoro-pop" popovertargetaction="hide">收起</button></div>
    <p class="muted" style="margin:0">注意力容易散？先只承诺学 10 分钟，到点就休息。</p>
    <div id="pomo-display" class="pomo-time">${fmtTime(pomo.left)}</div>
    <div class="pill-row" style="justify-content:center">
      ${[10, 15, 25].map((m) => `<button type="button" class="pill" data-pomo-min="${m}">${m} 分钟</button>`).join('')}
    </div>
    <div class="row-wrap" style="justify-content:center">
      <button type="button" class="btn btn-primary" id="pomo-toggle">${pomo.running ? '暂停' : '开始专注'}</button>
      <button type="button" class="btn" id="pomo-reset">重置</button>
    </div>`;
  $$('[data-pomo-min]', el).forEach((b) => b.addEventListener('click', () => {
    clearInterval(pomo.timer);
    pomo.running = false;
    pomo.secs = Number(b.dataset.pomoMin) * 60;
    pomo.left = pomo.secs;
    updatePomoUI();
  }));
  $('#pomo-toggle', el).addEventListener('click', () => {
    if (pomo.running) {
      clearInterval(pomo.timer);
      pomo.running = false;
    } else {
      if (pomo.left <= 0) pomo.left = pomo.secs;
      pomo.running = true;
      pomo.timer = setInterval(() => {
        pomo.left -= 1;
        if (pomo.left <= 0) {
          pomo.left = 0;
          clearInterval(pomo.timer);
          pomo.running = false;
          showToast('本轮专注完成！起身喝口水休息 3 分钟。');
        }
        updatePomoUI();
      }, 1000);
    }
    updatePomoUI();
  });
  $('#pomo-reset', el).addEventListener('click', () => {
    clearInterval(pomo.timer);
    pomo.running = false;
    pomo.left = pomo.secs;
    updatePomoUI();
  });
}

// ---- 显示与主题设置面板（三态主题开关放在独立设置面板） ----
function renderPrefsPop() {
  const el = $('#prefs-pop');
  if (!el) return;
  const theme = currentThemeSetting();
  const osDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  el.innerHTML = `<div class="pop-head"><strong>显示与阅读设置</strong><button type="button" class="btn btn-sm" popovertarget="prefs-pop" popovertargetaction="hide">关闭</button></div>
    <div class="pref-group">
      <span class="field-lbl">主题外观</span>
      <div class="pill-row">
        <button type="button" class="pill ${theme === 'system' ? 'pill-active' : ''}" data-theme-set="system" aria-pressed="${theme === 'system'}">跟随系统（${osDark ? '深色' : '亮色'}）</button>
        <button type="button" class="pill ${theme === 'light' ? 'pill-active' : ''}" data-theme-set="light" aria-pressed="${theme === 'light'}">亮色</button>
        <button type="button" class="pill ${theme === 'dark' ? 'pill-active' : ''}" data-theme-set="dark" aria-pressed="${theme === 'dark'}">深色</button>
      </div>
    </div>
    <div class="pref-group">
      <span class="field-lbl">正文字号</span>
      <div class="pill-row">
        ${[['md', '标准'], ['lg', '偏大'], ['xl', '特大']].map(([k, lbl]) =>
          `<button type="button" class="pill ${S.prefs.font === k ? 'pill-active' : ''}" data-font-set="${k}" aria-pressed="${S.prefs.font === k}">${lbl}</button>`
        ).join('')}
      </div>
    </div>
    <div class="pref-group">
      <span class="field-lbl">精读模式</span>
      <div class="pill-row">
        <button type="button" class="pill ${S.prefs.focus ? 'pill-active' : ''}" data-focus-set="1" aria-pressed="${S.prefs.focus}">专注模式（单卡）</button>
        <button type="button" class="pill ${!S.prefs.focus ? 'pill-active' : ''}" data-focus-set="0" aria-pressed="${!S.prefs.focus}">带目录栏</button>
      </div>
    </div>
    <div class="pref-group" style="margin-bottom:0">
      <span class="field-lbl">来源徽标（【课件原文】等）</span>
      <div class="pill-row" style="margin-bottom:0">
        <button type="button" class="pill ${S.prefs.cites === 'show' ? 'pill-active' : ''}" data-cite-set="show" aria-pressed="${S.prefs.cites === 'show'}">显示</button>
        <button type="button" class="pill ${S.prefs.cites === 'hide' ? 'pill-active' : ''}" data-cite-set="hide" aria-pressed="${S.prefs.cites === 'hide'}">隐藏降噪</button>
      </div>
    </div>`;

  $$('[data-theme-set]', el).forEach((b) => b.addEventListener('click', () => {
    applyTheme(b.dataset.themeSet);
    renderPrefsPop();
  }));
  $$('[data-font-set]', el).forEach((b) => b.addEventListener('click', () => {
    S.prefs.font = b.dataset.fontSet;
    save();
    applyPrefs();
    renderPrefsPop();
  }));
  $$('[data-focus-set]', el).forEach((b) => b.addEventListener('click', () => {
    S.prefs.focus = b.dataset.focusSet === '1';
    save();
    renderPrefsPop();
    if (currentRoute().v === 'notes') route();
  }));
  $$('[data-cite-set]', el).forEach((b) => b.addEventListener('click', () => {
    S.prefs.cites = b.dataset.citeSet;
    save();
    applyPrefs();
    renderPrefsPop();
  }));
}

// ---- 滚动隐藏顶栏 JS 回退（仅在不支持 container-type: scroll-state 时生效） ----
if (typeof CSS === 'undefined' || !CSS.supports || !CSS.supports('container-type', 'scroll-state')) {
  const bar = $('#site-bar');
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const y = clamp(window.scrollY, 0, maxY);
    if (y === lastY) return;
    if (bar) bar.classList.toggle('is-hidden', y > lastY && y > bar.offsetHeight + 12);
    lastY = y;
  }, { passive: true });
}

// ---- Hash 路由 ----
function currentRoute() {
  const raw = location.hash.replace(/^#/, '');
  const p = {};
  if (raw) {
    for (const part of raw.split('&')) {
      const idx = part.indexOf('=');
      if (idx > 0) p[decodeURIComponent(part.slice(0, idx))] = decodeURIComponent(part.slice(idx + 1));
    }
  }
  return { v: p.v || 'today', ...p };
}

function go(obj, replace = false) {
  const qs = Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  const next = '#' + qs;
  if (replace) history.replaceState(null, '', next);
  else location.hash = next;
  if (replace) route();
}

function bumpDaily(n = 1) {
  const k = todayISO();
  S.daily[k] = (S.daily[k] || 0) + n;
  save();
}

// 供 app-3.js 使用的知识点统计辅助函数
function kpStatus(kpId) {
  const matched = DATA.questions.filter((q) => q.kp.some((k) => k === kpId || k.startsWith(kpId + '.') || kpId.startsWith(k + '.')));
  if (!matched.length) return 'unseen';
  let ok = 0, bad = 0, seen = 0;
  for (const q of matched) {
    const a = S.attempts[q.id];
    if (!a) continue;
    seen++;
    if (a.status === 'ok') ok++;
    else bad++;
  }
  if (!seen) return 'unseen';
  if (bad > 0) return 'weak';
  return ok === seen ? 'ok' : 'mid';
}

function recordAttempt(q, status, choice = null) {
  const prev = S.attempts[q.id] || { count: 0 };
  S.attempts[q.id] = {
    status,
    count: (prev.count || 0) + 1,
    ts: new Date().toISOString(),
    choice: choice !== null ? choice : prev.choice ?? null,
  };
  if (status === 'bad' || status === 'mid') {
    const curW = S.wrong[q.id];
    S.wrong[q.id] = {
      qid: q.id,
      status,
      reason: curW ? curW.reason : '',
      ts: new Date().toISOString(),
      redoCount: curW ? (curW.redoCount || 0) + 1 : 0,
      resolved: false,
    };
  } else if (status === 'ok' && S.wrong[q.id]) {
    S.wrong[q.id].resolved = true;
    S.wrong[q.id].ts = new Date().toISOString();
    S.wrong[q.id].redoCount = (S.wrong[q.id].redoCount || 0) + 1;
  }
  bumpDaily(1);
}
