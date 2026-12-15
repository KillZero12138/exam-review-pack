/* app-3.js — 全部 10 个视图与全局路由/快捷键初始化 */

const VIEW_MAP = Object.fromEntries(DATA.views.map((v) => [v.id, v.label]));
const NOTE_MAP = Object.fromEntries(DATA.notes.map((n) => [n.id, n]));
const Q_MAP = Object.fromEntries(DATA.questions.map((q) => [q.id, q]));
const SYL_MAP = Object.fromEntries(DATA.syllabus.map((s) => [s.id, s]));
const LETTERS = 'ABCDEFGH';
const COURSE_NAME = CFG.courseName || '课程复习';
const STUDY_DAYS = Number(CFG.studyDays || 30);
const EXPORT_PREFIX = CFG.exportPrefix || '学习记录';
const SEARCH_PLACEHOLDER = CFG.searchPlaceholder || '输入关键词搜索概念、题目或知识点…';
const EXTRA = CFG.extraNotes || {};
const MAP_ID = (EXTRA.map && EXTRA.map.id) || '00';
const MAP_FILE = (EXTRA.map && EXTRA.map.file) || '00_考纲地图与学习清单.md';
const WRONG_ID = (EXTRA.wrong && EXTRA.wrong.id) || '05';
const WRONG_FILE = (EXTRA.wrong && EXTRA.wrong.file) || '05_错题本.md';
const CHEAT_ID = (EXTRA.cheat && EXTRA.cheat.id) || '07';
const CHEAT_FILE = (EXTRA.cheat && EXTRA.cheat.file) || '07_考前终极速查表.md';
const HAS_WIDGETS = () => Boolean(window.ReviewWidgets && window.ReviewWidgets.enabled());

function renderNav(active) {
  const ul = $('#nav-list');
  if (!ul) return;
  ul.innerHTML = DATA.views
    .filter((v) => v.id !== 'search')
    .map((v) => `<li><a href="#v=${v.id}" ${v.id === active ? 'aria-current="page"' : ''}>${esc(v.label)}</a></li>`)
    .join('');
}

function noteCardHTML(nid, idx, opts = {}) {
  const tpl = $(`template.card-t[data-note="${nid}"][data-i="${idx}"]`);
  if (!tpl) return `<div class="panel"><p class="muted">该卡片暂未生成，请先运行 <code>build.py md</code> 与 <code>build.py html</code>。</p></div>`;
  const mode = opts.mode || S.prefs.cardMode || 'full';
  const widget = tpl.dataset.widget || '';
  return `<div class="card-wrap" data-mode="${mode}" data-note="${nid}" data-i="${idx}" data-widget="${widget}">${tpl.innerHTML}</div>`;
}

// ---------- 1. 今日 ----------
function renderToday(viewEl, subEl) {
  const plan = DATA.plan || [];
  const doneCount = plan.filter((d) => S.checks[`day-${d.day}`]).length;
  const pct = plan.length ? Math.round((doneCount / plan.length) * 100) : 0;
  const curDay = clamp(dayDiff(S.start, todayISO()) + 1, 1, Math.max(1, plan.length));
  const todayItem = plan.find((d) => d.day === curDay) || plan[0];
  subEl.textContent = plan.length ? `第 ${curDay} / ${plan.length} 天 · 已打卡 ${doneCount} 项（${pct}%）` : `尚未生成 ${STUDY_DAYS} 天计划`;

  const wrongCount = Object.values(S.wrong).filter((w) => !w.resolved).length;
  const attemptCount = Object.keys(S.attempts).length;

  viewEl.innerHTML = `
    <div class="stat-grid">
      <div class="stat-box"><div class="stat-num">${doneCount}/${plan.length || STUDY_DAYS}</div><div class="stat-lbl">${plan.length || STUDY_DAYS} 天清单已完成</div></div>
      <div class="stat-box"><div class="stat-num">${attemptCount}/${DATA.questions.length}</div><div class="stat-lbl">累计已练题目</div></div>
      <div class="stat-box"><div class="stat-num">${wrongCount}</div><div class="stat-lbl">待重做错题</div></div>
      <div class="stat-box"><div class="stat-num">${DATA.meta.leaves}</div><div class="stat-lbl">考纲叶子节点</div></div>
    </div>
    <div class="panel">
      <div class="row-between">
        <div><strong>总体推进进度</strong> <span class="muted">（完成 ${pct}%）</span></div>
        <div class="row-wrap">
          <label for="start-date" class="muted" style="font-weight:700">开始日期：</label>
          <input id="start-date" type="date" class="input" style="width:auto" value="${esc(S.start)}">
        </div>
      </div>
      <div class="prog" style="margin-top:0.55rem" aria-label="学习清单进度 ${pct}%"><span style="width:${pct}%"></span></div>
      ${todayItem ? `<div class="panel panel-soft" style="margin:0.85rem 0 0">
        <div class="row-between">
          <strong>今天推荐：Day ${todayItem.day}</strong>
          <span class="badge badge-brand">${esc(todayItem.time || '建议 60 分钟')}</span>
        </div>
        <div style="margin-top:0.35rem">${todayItem.goal}</div>
        <div class="day-meta" style="margin-top:0.25rem">必读：${todayItem.read || '见清单'} ｜ 过关：${todayItem.pass_ || '完成打卡'}</div>
        <div class="pill-row" style="margin-bottom:0">
          ${(todayItem.views || ['notes']).map((vid) => `<a class="btn btn-sm btn-primary" href="#v=${vid}">去「${esc(VIEW_MAP[vid] || vid)}」</a>`).join('')}
          <button type="button" class="btn btn-sm ${S.checks[`day-${todayItem.day}`] ? 'btn-ok' : ''}" id="chk-today">${S.checks[`day-${todayItem.day}`] ? '✓ 今日已完成' : '打卡完成今天'}</button>
        </div>
      </div>` : ''}
    </div>
    <div class="panel">
      <div class="row-between" style="margin-bottom:0.5rem">
        <h2 style="margin:0">完整 ${plan.length || STUDY_DAYS} 天任务清单</h2>
        <span class="muted">点击左侧复选框逐项打勾</span>
      </div>
      ${plan.length ? `<div class="day-card">${plan.map((d) => {
        const key = `day-${d.day}`;
        const done = Boolean(S.checks[key]);
        return `<label class="check-row ${done ? 'done' : ''}" for="c-${key}">
          <input id="c-${key}" type="checkbox" data-day="${d.day}" ${done ? 'checked' : ''}>
          <div style="flex:1;min-width:0">
            <div class="row-between">
              <span><strong>Day ${d.day}</strong>${d.day === curDay ? ' <span class="badge badge-brand">今日</span>' : ''} ${d.group ? `<span class="badge">${esc(d.group)}</span>` : ''}</span>
              <span class="day-meta">${esc(d.time)}</span>
            </div>
            <div>${d.goal}</div>
            <div class="day-meta">阅读：${d.read} ｜ 过关标准：${d.pass_}</div>
          </div>
        </label>`;
      }).join('')}</div>` : `<p class="muted">未从 <code>${esc(MAP_FILE)}</code> 解析到学习清单表格，请生成后重新运行 <code>build.py html</code>。</p>`}
    </div>`;

  const sd = $('#start-date', viewEl);
  if (sd) sd.addEventListener('change', () => { if (sd.value) { S.start = sd.value; save(); route(); } });
  const ct = $('#chk-today', viewEl);
  if (ct && todayItem) ct.addEventListener('click', () => {
    const k = `day-${todayItem.day}`;
    S.checks[k] = !S.checks[k];
    save();
    showToast(S.checks[k] ? `已打卡 Day ${todayItem.day}` : `已取消 Day ${todayItem.day}`);
    route();
  });
  $$('input[data-day]', viewEl).forEach((chk) => chk.addEventListener('change', () => {
    const k = `day-${chk.dataset.day}`;
    if (chk.checked) S.checks[k] = true; else delete S.checks[k];
    save();
    chk.closest('.check-row').classList.toggle('done', chk.checked);
    const doneNow = plan.filter((d) => S.checks[`day-${d.day}`]).length;
    subEl.textContent = `第 ${curDay} / ${plan.length} 天 · 已打卡 ${doneNow} 项（${Math.round(doneNow / plan.length * 100)}%）`;
  }));
}

// ---------- 2. 考纲地图 ----------
function renderMap(viewEl, subEl, p) {
  let mod = p.mod || 'ALL';
  let imp = p.imp || 'ALL';
  let st = p.st || 'ALL';
  const syl = DATA.syllabus || [];
  subEl.textContent = `共 ${syl.length} 个节点（${DATA.meta.leaves} 个叶子知识点）`;

  const paint = () => {
    const filtered = syl.filter((n) => {
      if (mod !== 'ALL' && n.mod !== mod) return false;
      if (imp !== 'ALL' && n.imp !== imp) return false;
      if (st !== 'ALL' && kpStatus(n.id) !== st) return false;
      return true;
    });
    const statusLabel = { ok: '✓ 已掌握', mid: '◐ 部分掌握', weak: '✗ 薄弱', unseen: '○ 未练' };
    const statusCls = { ok: 'badge-ok', mid: 'badge-mid', weak: 'badge-bad', unseen: '' };
    viewEl.innerHTML = `<div class="panel">
      <div class="pill-row">
        <span class="muted" style="font-weight:700;align-self:center">模块：</span>
        ${['ALL', ...Array.from(new Set([...(CFG.modules || []).map((x) => x.id), ...syl.map((x) => x.mod).filter(Boolean)]))].map((m) => `<button type="button" class="pill ${mod === m ? 'pill-active' : ''}" data-fm="${esc(m)}">${m === 'ALL' ? '全部' : esc(m)}</button>`).join('')}
      </div>
      <div class="pill-row">
        <span class="muted" style="font-weight:700;align-self:center">重要度：</span>
        ${['ALL', '★★★', '★★', '★', '待确认'].map((i) => `<button type="button" class="pill ${imp === i ? 'pill-active' : ''}" data-fi="${esc(i)}">${i === 'ALL' ? '全部' : i}</button>`).join('')}
      </div>
      <div class="pill-row" style="margin-bottom:0">
        <span class="muted" style="font-weight:700;align-self:center">掌握态：</span>
        ${[['ALL', '全部'], ['weak', '✗ 薄弱'], ['unseen', '○ 未练'], ['ok', '✓ 已掌握']].map(([k, l]) => `<button type="button" class="pill ${st === k ? 'pill-active' : ''}" data-fs="${k}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="panel">
      <div class="muted" style="margin-bottom:0.4rem">筛选结果：<strong>${filtered.length}</strong> 行</div>
      ${filtered.length ? `<div class="tbl wide" tabindex="0" role="region" aria-label="考纲地图筛选表">
        <table>
          <thead><tr><th>编号</th><th>知识点</th><th>重要度</th><th>状态</th><th>真题证据</th><th>直达</th></tr></thead>
          <tbody>${filtered.map((n) => {
            const ks = kpStatus(n.id);
            const qHit = DATA.questions.find((q) => q.kp.some((k) => k === n.id || k.startsWith(n.id + '.')));
            const noteBtn = n.note && n.card !== null ? `<a class="btn btn-sm" href="#v=notes&amp;n=${n.note}&amp;c=${n.card}">读笔记</a>` : '<span class="muted">待建</span>';
            const qBtn = qHit ? `<a class="btn btn-sm" href="#v=practice&amp;set=${qHit.set}&amp;qid=${qHit.id}">练题</a>` : '';
            return `<tr>
              <td><code>${esc(n.id)}</code></td>
              <td>${'　'.repeat(n.depth)}${n.name}</td>
              <td>${esc(n.imp)}</td>
              <td><span class="badge ${statusCls[ks]}">${statusLabel[ks]}</span></td>
              <td>${esc(n.ev)}</td>
              <td><div class="row-wrap">${noteBtn}${qBtn}</div></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : `<p class="muted">没有符合筛选条件的知识点。</p>`}
    </div>`;
    $$('[data-fm]', viewEl).forEach((b) => b.addEventListener('click', () => { mod = b.dataset.fm; paint(); }));
    $$('[data-fi]', viewEl).forEach((b) => b.addEventListener('click', () => { imp = b.dataset.fi; paint(); }));
    $$('[data-fs]', viewEl).forEach((b) => b.addEventListener('click', () => { st = b.dataset.fs; paint(); }));
  };
  paint();
}

// ---------- 3. 精读笔记（专注单卡 + 30秒版/详解 + SVG 分布实验室） ----------
function renderNotes(viewEl, subEl, p) {
  const noteList = DATA.notes.filter((n) => (n.kind === 'mod' || n.kind === 'topic') && n.cards.length > 0);
  if (!noteList.length) {
    subEl.textContent = '暂无已生成的模块笔记';
    viewEl.innerHTML = `<div class="panel"><p>尚未检测到模块或专题 Markdown 笔记文件，请先生成笔记并运行 <code>build.py html</code>。</p><div id="standalone-lab"></div></div>`;
    if (HAS_WIDGETS()) window.ReviewWidgets.mount($('#standalone-lab', viewEl));
    return;
  }
  const activeN = NOTE_MAP[p.n] && (NOTE_MAP[p.n].kind === 'mod' || NOTE_MAP[p.n].kind === 'topic') ? NOTE_MAP[p.n] : noteList[0];
  let idx = clamp(Number(p.c || 0), 0, Math.max(0, activeN.cards.length - 1));
  if (p.sec) {
    const fi = activeN.cards.findIndex((c) => c.secId === p.sec || (c.cands || []).includes(p.sec));
    if (fi >= 0) idx = fi;
  }
  const curCard = activeN.cards[idx];
  const mode = S.prefs.cardMode || 'full';
  subEl.textContent = `${activeN.title} · 第 ${idx + 1} / ${activeN.cards.length} 张卡片`;

  viewEl.innerHTML = `
    <div class="pill-row no-print">
      ${noteList.map((n) => `<a class="pill ${n.id === activeN.id ? 'pill-active' : ''}" href="#v=notes&amp;n=${n.id}&amp;c=0">${esc(n.shortLabel || n.title.replace(/^模块[一二三四五六七八九十0-9]+\s+|^专题攻坚\s+/, n.id.toUpperCase() + ' '))}</a>`).join('')}
    </div>
    <div class="row-between no-print" style="margin-bottom:0.75rem">
      <div class="row-wrap">
        <button type="button" class="btn btn-sm ${mode === 'brief' ? 'btn-primary' : ''}" id="mode-brief" aria-pressed="${mode === 'brief'}">30 秒版</button>
        <button type="button" class="btn btn-sm ${mode === 'full' ? 'btn-primary' : ''}" id="mode-full" aria-pressed="${mode === 'full'}">详解版</button>
        <button type="button" class="btn btn-sm" id="toggle-focus" aria-pressed="${S.prefs.focus}">${S.prefs.focus ? '展开目录栏' : '专注模式（隐藏目录）'}</button>
        ${HAS_WIDGETS() ? '<button type="button" class="btn btn-sm" id="toggle-lab">互动直觉实验室</button>' : ''}
      </div>
      <span class="muted">← / → 键翻卡</span>
    </div>
    <div id="lab-slot" hidden></div>
    <div class="notes-shell ${S.prefs.focus ? 'focus-only' : ''}">
      <aside class="outline" aria-label="本篇目录">
        <h2>${esc(activeN.title)}</h2>
        ${activeN.cards.map((c, i) => `<button type="button" data-ci="${i}" ${i === idx ? 'aria-current="true"' : ''}>${i + 1}. ${esc(c.title)}</button>`).join('')}
      </aside>
      <div>
        ${noteCardHTML(activeN.id, idx, { mode })}
        <div id="card-lab-slot"></div>
        <div class="card-nav no-print">
          <button type="button" class="btn" id="prev-card" ${idx <= 0 ? 'disabled' : ''}>← 上一张</button>
          <span class="muted">${idx + 1} / ${activeN.cards.length}</span>
          <button type="button" class="btn btn-primary" id="next-card" ${idx >= activeN.cards.length - 1 ? 'disabled' : ''}>下一张 →</button>
        </div>
      </div>
    </div>`;

  if (HAS_WIDGETS() && curCard && curCard.widget && window.ReviewWidgets.has(curCard.widget)) {
    window.ReviewWidgets.mount($('#card-lab-slot', viewEl), curCard.widget);
  }
  const labSlot = $('#lab-slot', viewEl);
  const labBtn = $('#toggle-lab', viewEl);
  if (labBtn && labSlot && HAS_WIDGETS()) {
    labBtn.addEventListener('click', () => {
      labSlot.hidden = !labSlot.hidden;
      if (!labSlot.hidden && !labSlot.dataset.mounted) {
        labSlot.dataset.mounted = '1';
        window.ReviewWidgets.mount(labSlot, curCard && curCard.widget);
      }
    });
  }
  const setMode = (m) => {
    S.prefs.cardMode = m;
    save();
    const wrap = $('.card-wrap', viewEl);
    if (wrap) wrap.dataset.mode = m;
    $('#mode-brief', viewEl).classList.toggle('btn-primary', m === 'brief');
    $('#mode-brief', viewEl).setAttribute('aria-pressed', m === 'brief');
    $('#mode-full', viewEl).classList.toggle('btn-primary', m === 'full');
    $('#mode-full', viewEl).setAttribute('aria-pressed', m === 'full');
  };
  $('#mode-brief', viewEl).addEventListener('click', () => setMode('brief'));
  $('#mode-full', viewEl).addEventListener('click', () => setMode('full'));
  $('#toggle-focus', viewEl).addEventListener('click', () => {
    S.prefs.focus = !S.prefs.focus;
    save();
    route();
  });
  $$('[data-ci]', viewEl).forEach((b) => b.addEventListener('click', () => go({ v: 'notes', n: activeN.id, c: b.dataset.ci })));
  const prev = $('#prev-card', viewEl), next = $('#next-card', viewEl);
  if (prev && idx > 0) prev.addEventListener('click', () => go({ v: 'notes', n: activeN.id, c: idx - 1 }));
  if (next && idx < activeN.cards.length - 1) next.addEventListener('click', () => go({ v: 'notes', n: activeN.id, c: idx + 1 }));
}

// ---------- 4. 互动精讲 ----------
function renderInteract(viewEl, subEl, p) {
  const items = DATA.interactive || [];
  if (!items.length) {
    subEl.textContent = '暂无互动精讲卡片';
    viewEl.innerHTML = `<div class="panel"><p class="muted"><code>notes/_build/interactive/*.txt</code> 暂未添加卡片。</p></div>`;
    return;
  }
  const mod = p.mod || 'ALL';
  const filtered = mod === 'ALL' ? items : items.filter((x) => x.module === mod);
  const idx = clamp(Number(p.i || 0), 0, Math.max(0, filtered.length - 1));
  const cur = filtered[idx];
  const mods = ['ALL', ...Array.from(new Set(items.map((x) => x.module)))];
  subEl.textContent = `共 ${items.length} 张引导式互动卡 · 已练 ${Object.keys(S.interDone).length} 张`;

  if (!cur) {
    viewEl.innerHTML = `<div class="panel"><p class="muted">该筛选下暂无卡片。</p></div>`;
    return;
  }
  const prevMark = S.interDone[cur.id];
  viewEl.innerHTML = `
    <div class="pill-row">
      ${mods.map((m) => `<a class="pill ${m === mod ? 'pill-active' : ''}" href="#v=interact&amp;mod=${encodeURIComponent(m)}&amp;i=0">${m === 'ALL' ? '全部' : esc(m)}</a>`).join('')}
    </div>
    <div class="card-wrap">
      <article class="card">
        <div class="row-between">
          <span class="badge badge-brand">${esc(cur.module)} · ${esc(cur.id)}</span>
          ${prevMark ? `<span class="badge ${prevMark === 'ok' ? 'badge-ok' : 'badge-bad'}">${prevMark === 'ok' ? '✓ 上次想对了' : '✗ 上次卡住了'}</span>` : ''}
        </div>
        <h2 style="margin-top:0.5rem">${esc(cur.title)}</h2>
        <div class="panel panel-soft"><strong>先看场景 / 题目</strong>${cur.scene}</div>
        <div class="panel" style="border-color:var(--brand)"><strong>动脑提问</strong>${cur.prompt}</div>
        <button type="button" class="btn btn-primary" id="reveal-inter">想好了，看解析</button>
        <div id="inter-ans" hidden style="margin-top:0.9rem">
          <div class="panel panel-soft"><strong>解析过程</strong>${cur.answer}</div>
          ${cur.warn ? `<div class="panel" style="background:var(--mid-soft);border-color:var(--mid)"><strong>易错提醒</strong>${cur.warn}</div>` : ''}
          ${cur.checks && cur.checks.length ? `<div class="muted"><strong>自查要点：</strong><ul>${cur.checks.map((c) => `<li>${c}</li>`).join('')}</ul></div>` : ''}
          <div class="row-wrap" style="margin-top:0.75rem">
            <button type="button" class="btn btn-ok" data-irate="ok">✓ 我想对了</button>
            <button type="button" class="btn btn-bad" data-irate="bad">✗ 没想透 / 错了</button>
            ${cur.target && cur.target[0] && cur.target[1] !== null ? `<a class="btn btn-sm" href="#v=notes&amp;n=${cur.target[0]}&amp;c=${cur.target[1]}">回到对应笔记</a>` : ''}
          </div>
          <div class="muted" style="margin-top:0.5rem">来源：${esc(cur.source)}</div>
        </div>
      </article>
      <div class="card-nav">
        <button type="button" class="btn" id="iprev" ${idx <= 0 ? 'disabled' : ''}>← 上一张</button>
        <span class="muted">${idx + 1} / ${filtered.length}</span>
        <button type="button" class="btn btn-primary" id="inext" ${idx >= filtered.length - 1 ? 'disabled' : ''}>下一张 →</button>
      </div>
    </div>`;

  $('#reveal-inter', viewEl).addEventListener('click', (e) => {
    $('#inter-ans', viewEl).hidden = false;
    e.currentTarget.hidden = true;
  });
  $$('[data-irate]', viewEl).forEach((b) => b.addEventListener('click', () => {
    S.interDone[cur.id] = b.dataset.irate;
    bumpDaily(1);
    showToast(b.dataset.irate === 'ok' ? '已标记：想对了' : '已标记：建议回看对应笔记');
    if (idx < filtered.length - 1) go({ v: 'interact', mod, i: idx + 1 });
    else route();
  }));
  const ip = $('#iprev', viewEl), nx = $('#inext', viewEl);
  if (ip && idx > 0) ip.addEventListener('click', () => go({ v: 'interact', mod, i: idx - 1 }));
  if (nx && idx < filtered.length - 1) nx.addEventListener('click', () => go({ v: 'interact', mod, i: idx + 1 }));
}

// ---------- 5. 刷题（含模拟卷逐点录分与模块失分统计） ----------
function mockSummaryHTML(setId) {
  const qs = DATA.questions.filter((q) => q.set === setId);
  if (!qs.length) return '';
  const bag = S.mockScores[setId] || {};
  let totalGot = 0, totalMax = 0;
  const modLoss = {};
  for (const q of qs) {
    totalMax += q.score;
    const qb = bag[q.id] || {};
    let qGot = 0;
    (q.rubric || []).forEach((r, ri) => {
      const val = Number(qb[ri] ?? 0);
      qGot += Number.isFinite(val) ? clamp(val, 0, r.score) : 0;
    });
    totalGot += qGot;
    const mod = (q.kp[0] || '其他').split('.')[0];
    if (!modLoss[mod]) modLoss[mod] = { max: 0, got: 0 };
    modLoss[mod].max += q.score;
    modLoss[mod].got += qGot;
  }
  return `<div class="panel panel-soft">
    <div class="row-between">
      <div><strong>${esc(setId)} 当前得分：</strong><span style="font-size:1.3rem;font-weight:800;color:var(--brand-ink)">${totalGot.toFixed(1)}</span> / ${totalMax.toFixed(1)} 分</div>
      <span class="muted">在每道题展开答案后逐个得分点录分，自动汇总</span>
    </div>
    <div class="pill-row" style="margin-bottom:0">
      ${Object.entries(modLoss).sort().map(([m, st]) => {
        const lost = st.max - st.got;
        return `<span class="badge ${lost > 0 ? 'badge-mid' : 'badge-ok'}">${esc(m)} 失分 ${lost.toFixed(1)} / ${st.max.toFixed(1)}</span>`;
      }).join('')}
    </div>
  </div>`;
}

function renderPractice(viewEl, subEl, p) {
  const sets = (DATA.sets || []).filter((s) => s.n > 0);
  if (!sets.length) {
    subEl.textContent = '题库暂为空';
    viewEl.innerHTML = `<div class="panel"><p class="muted"><code>notes/_build/questions.json</code> 暂无题目。</p></div>`;
    return;
  }
  const activeSet = p.set && sets.some((s) => s.id === p.set) ? p.set : sets[0].id;
  const qs = DATA.questions.filter((q) => q.set === activeSet);
  const activeSetObj = sets.find((s) => s.id === activeSet);
  const isMock = Boolean(activeSetObj && activeSetObj.kind === 'mock');
  const sum = qs.reduce((a, q) => a + q.score, 0);
  subEl.textContent = `${activeSetObj.label} · ${qs.length} 题 · 合计 ${sum} 分`;

  const statusText = { ok: '✓ 对', mid: '◐ 半对', bad: '✗ 错' };
  const statusCls = { ok: 'badge-ok', mid: 'badge-mid', bad: 'badge-bad' };

  viewEl.innerHTML = `
    <div class="pill-row">
      ${sets.map((s) => `<a class="pill ${s.id === activeSet ? 'pill-active' : ''}" href="#v=practice&amp;set=${s.id}">${esc(s.label)}（${s.n}）</a>`).join('')}
    </div>
    ${isMock ? `<div id="mock-summary">${mockSummaryHTML(activeSet)}</div>` : ''}
    <div id="q-list">${qs.map((q, i) => {
      const att = S.attempts[q.id];
      const qb = (S.mockScores[activeSet] && S.mockScores[activeSet][q.id]) || {};
      return `<article class="panel" id="q-${esc(q.id)}">
        <div class="row-between">
          <div><span class="badge badge-brand">题 ${i + 1} · ${esc(q.type)} · ${q.score} 分</span> <code class="muted">${esc(q.id)}</code></div>
          <span class="badge ${att ? statusCls[att.status] : ''}" id="qst-${esc(q.id)}">${att ? statusText[att.status] : '○ 未评'}</span>
        </div>
        <div style="margin-top:0.55rem">${q.q}</div>
        ${q.options && q.options.length ? `<div class="q-opts" data-qid="${esc(q.id)}">${q.options.map((o, oi) =>
          `<label class="q-opt"><input type="radio" name="opt-${esc(q.id)}" value="${oi}" ${att && att.choice === oi ? 'checked' : ''}><span><strong>${LETTERS[oi] || oi + 1}.</strong> ${o}</span></label>`
        ).join('')}</div>` : ''}
        <details class="ans-fold" data-ans="${esc(q.id)}">
          <summary>查看答案、评分要点与详细解析</summary>
          <div class="fold-body">
            ${q.options && q.answer !== null && q.answer !== undefined ? `<p><strong>正确选项：</strong>${LETTERS[q.answer] || q.answer + 1}</p>` : ''}
            <div><strong>标准答案：</strong>${q.a}</div>
            ${q.rubric && q.rubric.length ? `<div style="margin-top:0.6rem"><strong>评分要点（合计 ${q.score} 分）：</strong>
              <div class="panel panel-soft" style="padding:0.5rem 0.75rem;margin-top:0.35rem">${q.rubric.map((r, ri) =>
                isMock
                  ? `<div class="rubric-row"><label for="rb-${esc(q.id)}-${ri}" style="flex:1">${r.point} <span class="muted">（满分 ${r.score} 分）</span></label><input id="rb-${esc(q.id)}-${ri}" type="number" min="0" max="${r.score}" step="0.5" value="${qb[ri] ?? 0}" data-mock-rb="${esc(q.id)}" data-ri="${ri}" data-max="${r.score}"></div>`
                  : `<div class="rubric-row"><span>${r.point}</span><span class="badge">${r.score} 分</span></div>`
              ).join('')}</div></div>` : ''}
            ${q.explain ? `<div style="margin-top:0.5rem"><strong>详细解析：</strong>${q.explain}</div>` : ''}
            ${q.trap ? `<div class="panel" style="background:var(--mid-soft);border-color:var(--mid);margin:0.55rem 0 0;padding:0.6rem 0.85rem"><strong>易错提示：</strong>${q.trap}</div>` : ''}
            <div class="muted" style="margin-top:0.55rem">知识点：${q.kp.map((k) => `<code>${esc(k)}</code>`).join(' ')} ｜ 来源：${esc(q.source)}
              ${q.target && q.target[0] && q.target[1] !== null ? ` ｜ <a href="#v=notes&amp;n=${q.target[0]}&amp;c=${q.target[1]}">回看笔记</a>` : ''}
            </div>
          </div>
        </details>
        <div class="row-wrap" style="margin-top:0.5rem">
          <span class="muted" style="font-weight:700">自评：</span>
          <button type="button" class="btn btn-sm btn-ok" data-rate="ok" data-qid="${esc(q.id)}">✓ 对</button>
          <button type="button" class="btn btn-sm btn-mid" data-rate="mid" data-qid="${esc(q.id)}">◐ 半对（入错题本）</button>
          <button type="button" class="btn btn-sm btn-bad" data-rate="bad" data-qid="${esc(q.id)}">✗ 错（入错题本）</button>
        </div>
      </article>`;
    }).join('')}</div>`;

  // 若携带 qid 跳转，滚动到位
  if (p.qid) {
    const tgt = document.getElementById(`q-${p.qid}`);
    if (tgt) tgt.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  // 选项高亮提示（展开答案时显示）
  $$('details[data-ans]', viewEl).forEach((dt) => dt.addEventListener('toggle', () => {
    const q = Q_MAP[dt.dataset.ans];
    if (!q || !q.options || !q.options.length || q.answer === null || q.answer === undefined) return;
    const picked = $(`input[name="opt-${CSS.escape(q.id)}"]:checked`, viewEl);
    $$(`.q-opts[data-qid="${CSS.escape(q.id)}"] .q-opt`, viewEl).forEach((lbl, idx) => {
      lbl.classList.remove('is-right', 'is-wrong');
      if (dt.open) {
        if (idx === q.answer) lbl.classList.add('is-right');
        else if (picked && Number(picked.value) === idx) lbl.classList.add('is-wrong');
      }
    });
  }));
  $$('[data-rate]', viewEl).forEach((b) => b.addEventListener('click', () => {
    const q = Q_MAP[b.dataset.qid];
    if (!q) return;
    const picked = $(`input[name="opt-${CSS.escape(q.id)}"]:checked`, viewEl);
    recordAttempt(q, b.dataset.rate, picked ? Number(picked.value) : null);
    const stEl = document.getElementById(`qst-${q.id}`);
    if (stEl) {
      stEl.className = `badge ${statusCls[b.dataset.rate]}`;
      stEl.textContent = statusText[b.dataset.rate];
    }
    showToast(b.dataset.rate === 'ok' ? '已记录：做对了' : '已自动加入「错题本与闪卡」');
  }));
  $$('[data-mock-rb]', viewEl).forEach((inp) => inp.addEventListener('input', () => {
    const qid = inp.dataset.mockRb;
    const ri = inp.dataset.ri;
    const maxv = Number(inp.dataset.max);
    const val = clamp(Number(inp.value) || 0, 0, maxv);
    if (!S.mockScores[activeSet]) S.mockScores[activeSet] = {};
    if (!S.mockScores[activeSet][qid]) S.mockScores[activeSet][qid] = {};
    S.mockScores[activeSet][qid][ri] = val;
    save();
    const sumEl = $('#mock-summary', viewEl);
    if (sumEl) sumEl.innerHTML = mockSummaryHTML(activeSet);
  }));
}

// ---------- 6. 错题本与闪卡 ----------
function wrongToMarkdown(entries) {
  const rows = [
    '| 日期 | 题号 | 题型与分值 | 知识点 | 自评 | 重做次数 | 错因与下次避免动作 | 来源 |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const w of entries) {
    const q = Q_MAP[w.qid];
    if (!q) continue;
    const dt = (w.ts || '').slice(0, 10) || todayISO();
    const st = w.resolved ? '已改对' : (w.status === 'mid' ? '半对' : '错');
    const reason = (w.reason || '待补写错因').replace(/[\r\n|]+/g, ' ');
    rows.push(`| ${dt} | ${q.id} | ${q.type} ${q.score}分 | ${q.kp.join('、')} | ${st} | ${w.redoCount || 0} | ${reason} | ${q.source.replace(/\|/g, '/')} |`);
  }
  return rows.join('\n');
}

function renderWrong(viewEl, subEl, p) {
  const allEntries = Object.values(S.wrong).filter((w) => Q_MAP[w.qid]);
  const active = allEntries.filter((w) => !w.resolved);
  const mode = p.mode === 'flash' ? 'flash' : 'list';
  subEl.textContent = `待重做 ${active.length} 题 · 历史错题 ${allEntries.length} 题`;

  if (mode === 'flash' && active.length) {
    const idx = clamp(Number(p.i || 0), 0, active.length - 1);
    const w = active[idx];
    const q = Q_MAP[w.qid];
    viewEl.innerHTML = `
      <div class="pill-row">
        <a class="pill" href="#v=wrong&amp;mode=list">← 返回错题列表</a>
        <span class="badge badge-brand">闪卡 ${idx + 1} / ${active.length}</span>
      </div>
      <div class="card-wrap"><article class="card">
        <div class="row-between"><span class="badge badge-bad">${w.status === 'mid' ? '◐ 上次半对' : '✗ 上次做错'} · 重做 ${w.redoCount || 0} 次</span><code>${esc(q.id)}</code></div>
        <div style="margin-top:0.65rem">${q.q}</div>
        <button type="button" class="btn btn-primary" id="flip-card">翻转看答案</button>
        <div id="fc-back" hidden style="margin-top:0.85rem">
          <div class="panel panel-soft"><strong>标准答案：</strong>${q.a}</div>
          ${q.explain ? `<div style="margin-top:0.45rem"><strong>解析：</strong>${q.explain}</div>` : ''}
          ${q.trap ? `<div class="panel" style="background:var(--mid-soft);border-color:var(--mid);margin-top:0.45rem"><strong>易错提示：</strong>${q.trap}</div>` : ''}
          <div class="row-wrap" style="margin-top:0.75rem">
            <button type="button" class="btn btn-ok" id="fc-ok">✓ 这次做对了（移出待重做）</button>
            <button type="button" class="btn btn-bad" id="fc-bad">✗ 还是不会（留在错题本）</button>
          </div>
        </div>
      </article></div>`;
    $('#flip-card', viewEl).addEventListener('click', (e) => { $('#fc-back', viewEl).hidden = false; e.currentTarget.hidden = true; });
    $('#fc-ok', viewEl).addEventListener('click', () => {
      recordAttempt(q, 'ok');
      showToast('已标记改对！');
      go({ v: 'wrong', mode: 'flash', i: 0 }, true);
    });
    $('#fc-bad', viewEl).addEventListener('click', () => {
      recordAttempt(q, 'bad');
      showToast('已增加重做次数，下次继续');
      go({ v: 'wrong', mode: 'flash', i: (idx + 1) % active.length }, true);
    });
    return;
  }

  const mdText = wrongToMarkdown(allEntries);
  viewEl.innerHTML = `
    <div class="panel">
      <div class="row-between">
        <div class="row-wrap">
          ${active.length ? `<a class="btn btn-primary" href="#v=wrong&amp;mode=flash&amp;i=0">再练一次（只出错题，${active.length} 题）</a>` : '<span class="muted">目前没有待重做的错题。</span>'}
        </div>
        <span class="copy-wrap">
          <button type="button" class="btn copy-btn" id="copy-wrong-md" ${allEntries.length ? '' : 'disabled'}>复制为 Markdown</button>
          <span class="copy-tip" role="status"></span>
        </span>
      </div>
      <p class="muted" style="margin:0.5rem 0 0">在「刷题」中自评为「✗ 错」或「◐ 半对」的题目会自动进入此处；点击「复制为 Markdown」可直接粘进 <code>${esc(WRONG_FILE)}</code>。</p>
    </div>
    ${allEntries.length ? allEntries.map((w) => {
      const q = Q_MAP[w.qid];
      return `<div class="panel">
        <div class="row-between">
          <div><span class="badge ${w.resolved ? 'badge-ok' : (w.status === 'mid' ? 'badge-mid' : 'badge-bad')}">${w.resolved ? '✓ 已改对' : (w.status === 'mid' ? '◐ 半对' : '✗ 错')}</span> <code>${esc(q.id)}</code> · ${esc(q.type)} ${q.score}分</div>
          <span class="muted">${(w.ts || '').slice(0, 10)} · 重做 ${w.redoCount || 0} 次</span>
        </div>
        <div style="margin-top:0.45rem">${q.q}</div>
        <div style="margin-top:0.55rem">
          <label class="field-lbl" for="wr-${esc(w.qid)}">我的错因记录</label>
          <textarea class="input" id="wr-${esc(w.qid)}" data-wreason="${esc(w.qid)}" placeholder="写下真正卡住的那一步（例如：忘了验证定义域 x>0）">${esc(w.reason || '')}</textarea>
        </div>
        <div class="row-wrap" style="margin-top:0.5rem">
          <a class="btn btn-sm" href="#v=practice&amp;set=${q.set}&amp;qid=${q.id}">去原题看解析</a>
          ${q.target && q.target[0] && q.target[1] !== null ? `<a class="btn btn-sm" href="#v=notes&amp;n=${q.target[0]}&amp;c=${q.target[1]}">回看笔记</a>` : ''}
        </div>
      </div>`;
    }).join('') : `<div class="panel panel-soft"><p style="margin:0">还没有错题记录。去 <a href="#v=practice">刷题</a> 做几道题，自评「半对」或「错」就会自动收进来。</p></div>`}
    ${NOTE_MAP[WRONG_ID] && NOTE_MAP[WRONG_ID].cards.length ? `<details class="ans-fold"><summary>查看 ${esc(WRONG_FILE)} 使用规范</summary><div class="fold-body">${noteCardHTML(WRONG_ID, 0, { mode: 'full' })}</div></details>` : ''}`;

  $$('[data-wreason]', viewEl).forEach((ta) => ta.addEventListener('change', () => {
    const id = ta.dataset.wreason;
    if (S.wrong[id]) { S.wrong[id].reason = ta.value; save(); showToast('已保存错因'); }
  }));
  const cp = $('#copy-wrong-md', viewEl);
  if (cp && allEntries.length) cp.addEventListener('click', () => copyTextWithFeedback(cp, mdText));
}

// ---------- 7. 我的弱点 ----------
function renderWeak(viewEl, subEl) {
  const agg = {};
  for (const [qid, att] of Object.entries(S.attempts)) {
    const q = Q_MAP[qid];
    if (!q) continue;
    for (const kp of q.kp) {
      if (!agg[kp]) agg[kp] = { kp, total: 0, bad: 0, mid: 0, ok: 0 };
      agg[kp].total++;
      agg[kp][att.status] = (agg[kp][att.status] || 0) + 1;
    }
  }
  const rows = Object.values(agg)
    .map((r) => ({ ...r, miss: r.bad * 2 + r.mid }))
    .filter((r) => r.miss > 0)
    .sort((a, b) => b.miss - a.miss || b.bad - a.bad);
  const hasAny = Object.keys(S.attempts).length > 0;
  subEl.textContent = hasAny ? `按 ${Object.keys(S.attempts).length} 条刷题记录实时统计` : '还没有记录';

  if (!hasAny) {
    viewEl.innerHTML = `<div class="panel"><p><strong>还没有记录。</strong></p><p class="muted" style="margin-bottom:0">先去 <a href="#v=practice">刷题</a> 完成并自评几道题，这里就会按真实错误次数排出你最该优先补强的知识点。</p></div>`;
    return;
  }
  if (!rows.length) {
    viewEl.innerHTML = `<div class="panel"><p><strong>太棒了！当前已自评的题目全部做对，暂时没有薄弱知识点。</strong></p><a class="btn btn-primary" href="#v=practice">继续挑战下一组题</a></div>`;
    return;
  }
  viewEl.innerHTML = `<div class="panel">
    <p class="muted" style="margin-top:0">按「错题×2 + 半对×1」实时排序，优先点击右侧「回看笔记」。</p>
    <div class="tbl sl" tabindex="0" role="region" aria-label="薄弱知识点排行">
      <table>
        <thead><tr><th>知识点</th><th>错误 / 半对 / 总计</th><th>重要度</th><th>去补强</th></tr></thead>
        <tbody>${rows.map((r) => {
          const s = SYL_MAP[r.kp];
          return `<tr>
            <td><code>${esc(r.kp)}</code> ${s ? s.name : ''}</td>
            <td>错 ${r.bad} / 半对 ${r.mid} / 共 ${r.total}</td>
            <td>${s ? esc(s.imp) : '—'}</td>
            <td>${s && s.note && s.card !== null ? `<a class="btn btn-sm btn-primary" href="#v=notes&amp;n=${s.note}&amp;c=${s.card}">回看笔记</a>` : '<span class="muted">无对应锚点</span>'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </div>`;
}

// ---------- 8. 速查表 ----------
function renderCheat(viewEl, subEl) {
  const n = NOTE_MAP[CHEAT_ID];
  subEl.textContent = n && n.cards.length ? '考前 A4 干净打印排版' : '速查表尚未生成';
  if (!n || !n.cards.length) {
    viewEl.innerHTML = `<div class="panel"><p class="muted"><code>${esc(CHEAT_FILE)}</code> 尚未生成，请先运行 <code>build.py md</code> 与 <code>build.py html</code>。</p></div>`;
    return;
  }
  viewEl.innerHTML = `<div class="panel no-print">
      <div class="row-between">
        <span>已隐藏导航与按钮样式，点击右侧可直接打印或存为 PDF。</span>
        <button type="button" class="btn btn-primary" id="print-cheat">打印速查表</button>
      </div>
    </div>
    ${n.cards.map((_, i) => `<div style="margin-bottom:0.85rem">${noteCardHTML(CHEAT_ID, i, { mode: 'full' })}</div>`).join('')}`;
  $('#print-cheat', viewEl).addEventListener('click', () => window.print());
}

// ---------- 9. 搜索 ----------
function renderSearch(viewEl, subEl, p) {
  let qText = p.q || '';
  subEl.textContent = '搜索笔记标题、正文、考纲、题目与公式';
  viewEl.innerHTML = `<div class="panel">
      <label class="field-lbl" for="search-inp">输入关键词（支持标题、正文、考点编号与公式关键词）</label>
      <input id="search-inp" type="search" class="input" placeholder="${esc(SEARCH_PLACEHOLDER)}" value="${esc(qText)}" autofocus>
    </div>
    <div id="search-res"></div>`;
  const inp = $('#search-inp', viewEl);
  const res = $('#search-res', viewEl);

  const run = () => {
    const term = inp.value.trim();
    if (!term) { res.innerHTML = `<p class="muted">输入任意关键词即可实时检索全部离线内容。</p>`; return; }
    const low = term.toLowerCase();
    const hits = [];
    for (const n of DATA.notes) {
      n.cards.forEach((c, i) => {
        if ((c.title + ' ' + (c.snippet || '')).toLowerCase().includes(low)) {
          const href = n.id === CHEAT_ID ? '#v=cheat' : (n.id === WRONG_ID ? '#v=wrong' : `#v=notes&n=${n.id}&c=${i}`);
          hits.push({ kind: '笔记', title: `${n.title} · ${c.title}`, sub: (c.snippet || '').slice(0, 90), href });
        }
      });
    }
    for (const qq of DATA.questions) {
      const hay = (qq.id + ' ' + qq.kp.join(' ') + ' ' + qq.q + ' ' + qq.a + ' ' + qq.explain).toLowerCase();
      if (hay.includes(low)) {
        hits.push({ kind: '题目', title: `${qq.id}（${qq.set} · ${qq.type}）`, sub: `知识点：${qq.kp.join('、')}`, href: `#v=practice&set=${qq.set}&qid=${qq.id}` });
      }
    }
    for (const it of DATA.interactive || []) {
      const hay = (it.id + ' ' + it.title + ' ' + it.scene + ' ' + it.prompt).toLowerCase();
      if (hay.includes(low)) {
        hits.push({ kind: '互动', title: `${it.id} · ${it.title}`, sub: `模块：${it.module}`, href: `#v=interact&mod=${encodeURIComponent(it.module)}&i=0` });
      }
    }
    res.innerHTML = `<p class="muted">找到 <strong>${hits.length}</strong> 条匹配结果</p>` +
      hits.slice(0, 60).map((h) => `<div class="panel search-hit" style="padding:0.75rem 1rem">
        <div class="row-between"><span><span class="badge">${h.kind}</span> <strong>${esc(h.title)}</strong></span><a class="btn btn-sm" href="${h.href}">打开</a></div>
        <div class="muted" style="margin-top:0.2rem">${esc(h.sub)}</div>
      </div>`).join('');
  };
  inp.addEventListener('input', run);
  run();
}

// ---------- 10. 数据（导入 / 导出 / 清空确认 dialog） ----------
function renderData(viewEl, subEl) {
  subEl.textContent = storageOK ? '本地存储（localStorage）运行正常' : 'localStorage 不可用（内存暂存中）';
  const rawLen = JSON.stringify(S).length;
  viewEl.innerHTML = `
    <div class="stat-grid">
      <div class="stat-box"><div class="stat-num">${storageOK ? '正常' : '受限'}</div><div class="stat-lbl">localStorage 状态</div></div>
      <div class="stat-box"><div class="stat-num">${(rawLen / 1024).toFixed(1)} KB</div><div class="stat-lbl">当前学习记录体积</div></div>
      <div class="stat-box"><div class="stat-num">${Object.keys(S.attempts).length}</div><div class="stat-lbl">刷题记录条数</div></div>
      <div class="stat-box"><div class="stat-num">${Object.keys(S.wrong).length}</div><div class="stat-lbl">错题记录条数</div></div>
    </div>
    <div class="panel">
      <h2 style="margin-top:0">备份与恢复</h2>
      <p class="muted">所有进度、打卡、自评、错题原因与模拟卷得分均仅存在你本机浏览器中。换设备或清理浏览器缓存前请导出 JSON。</p>
      <div class="row-wrap">
        <button type="button" class="btn btn-primary" id="btn-export">导出学习记录 JSON</button>
        <label class="btn" for="inp-import" style="cursor:pointer">导入 JSON 备份</label>
        <input id="inp-import" type="file" accept="application/json,.json" class="visually-hidden">
        <button type="button" class="btn btn-danger" id="btn-clear">清空所有记录</button>
      </div>
    </div>
    <div class="panel panel-soft">
      <h2 style="margin-top:0">快捷工具</h2>
      <div class="row-wrap">
        <button type="button" class="btn" popovertarget="pomodoro-pop">打开番茄微专注</button>
        <button type="button" class="btn" popovertarget="term-pop">打开零基础术语表</button>
        <button type="button" class="btn" popovertarget="prefs-pop">外观与字号设置</button>
      </div>
    </div>`;

  $('#btn-export', viewEl).addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `${EXPORT_PREFIX}_${todayISO()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已触发 JSON 导出');
  });
  $('#inp-import', viewEl).addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object') throw new Error('格式无效');
        S = sanitizeState(parsed);
        save();
        applyPrefs();
        showToast('导入成功，进度已恢复');
        route();
      } catch (err) {
        showToast('导入失败：JSON 格式不正确');
      }
    };
    reader.readAsText(file, 'utf-8');
  });
  $('#btn-clear', viewEl).addEventListener('click', async () => {
    const ok = await confirmModal('确认清空所有学习记录？', '将删除本机保存的学习清单打卡、刷题自评、模拟卷得分和错题本笔记。此操作无法撤销，建议先导出 JSON 备份。', '确认清空');
    if (!ok) return;
    S = freshState();
    store.del();
    save();
    applyPrefs();
    showToast('已清空所有学习记录');
    route();
  });
}

// ---------- 路由分发 ----------
const RENDERERS = {
  today: renderToday,
  map: renderMap,
  notes: renderNotes,
  interact: renderInteract,
  practice: renderPractice,
  wrong: renderWrong,
  weak: renderWeak,
  cheat: renderCheat,
  search: renderSearch,
  data: renderData,
};

function route() {
  const p = currentRoute();
  const v = RENDERERS[p.v] ? p.v : 'today';
  renderNav(v);
  const titleEl = $('#view-title');
  const subEl = $('#view-sub');
  const viewEl = $('#view');
  titleEl.textContent = VIEW_MAP[v] || COURSE_NAME;
  document.title = `${VIEW_MAP[v] || '学习'} | ${COURSE_NAME}`;
  subEl.textContent = '';
  RENDERERS[v](viewEl, subEl, p);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

// 全局快捷键（/ 搜索，←/→ 在精读笔记翻卡）
window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') {
    e.preventDefault();
    go({ v: 'search' });
  } else if (currentRoute().v === 'notes') {
    if (e.key === 'ArrowLeft') { const b = $('#prev-card'); if (b && !b.disabled) b.click(); }
    if (e.key === 'ArrowRight') { const b = $('#next-card'); if (b && !b.disabled) b.click(); }
  }
});

// 初始化
applyPrefs();
updateStoreBanner();
renderTermsPop();
renderPomoPop();
renderPrefsPop();
window.addEventListener('hashchange', route);
route();
