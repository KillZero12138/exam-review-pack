/* app-2.js — 可插拔零基础交互小组件注册表（纯内联 JS + SVG，零外部库）
   内置 prob-dist-lab（normal / binomial / crit）仅在 course.json 的 widgets 包含 'prob-dist-lab' 时启用。
   其他课程可在 notes/_build/html/custom-widgets.js 中通过 window.ReviewWidgets.register(kind, { label, render }) 扩展。 */

// ---- 数值特殊函数（高精度近似，纯 JS） ----
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}
function normPDF(x, mu = 0, sigma = 1) {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}
function normCDF(x, mu = 0, sigma = 1) {
  return 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));
}
function normInvCDF(p) {
  // Acklam's rational approximation (error < 1.15e-9)
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425, phigh = 1 - plow;
  let q, r;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= phigh) {
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

// Lanczos log-gamma
function logGamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function gammaincP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 1; n <= 120; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-10) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d;
  for (let i = 1; i <= 120; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-10) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function betacf(a, b, x) {
  const MAXIT = 120, EPS = 3e-10, FPMIN = 1e-30;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function betainc(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
  return 1 - bt * betacf(b, a, 1 - x) / b;
}

function tPDF(x, df) {
  return Math.exp(logGamma((df + 1) / 2) - logGamma(df / 2)) / Math.sqrt(df * Math.PI) * Math.pow(1 + (x * x) / df, -(df + 1) / 2);
}
function tCDF(x, df) {
  const t2 = x * x;
  const ib = betainc(df / 2, 0.5, df / (df + t2));
  return x >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}
function chi2PDF(x, df) {
  if (x <= 0) return 0;
  const k = df / 2;
  return Math.exp((k - 1) * Math.log(x) - x / 2 - k * Math.LN2 - logGamma(k));
}
function chi2CDF(x, df) {
  return gammaincP(df / 2, Math.max(0, x) / 2);
}
function invCDFByBisect(cdfFn, p, lo, hi) {
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    if (cdfFn(mid) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}
function binomPMF(n, p, k) {
  if (k < 0 || k > n) return 0;
  const logC = logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
  return Math.exp(logC + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

// ---- SVG 实验室组件渲染 ----
function mountDistLab(container, initialKind = 'normal') {
  let kind = initialKind;
  container.className = 'lab-box no-print';
  container.innerHTML = `<div class="lab-head">
      <strong>分布直觉实验室（拖动滑块实时看面积）</strong>
      <div class="row-wrap">
        <button type="button" class="pill ${kind === 'normal' ? 'pill-active' : ''}" data-lab="normal">正态 N(μ,σ²) 与 Φ(z)</button>
        <button type="button" class="pill ${kind === 'binomial' ? 'pill-active' : ''}" data-lab="binomial">二项 B(n,p)</button>
        <button type="button" class="pill ${kind === 'crit' ? 'pill-active' : ''}" data-lab="crit">Z / t / χ² 拒绝域</button>
      </div>
    </div>
    <div id="lab-body-${Math.random().toString(36).slice(2, 7)}"></div>`;
  const body = container.lastElementChild;

  const paint = () => {
    $$('[data-lab]', container).forEach((b) => {
      const active = b.dataset.lab === kind;
      b.classList.toggle('pill-active', active);
      b.setAttribute('aria-pressed', active);
    });
    if (kind === 'normal') renderNormalWidget(body);
    else if (kind === 'binomial') renderBinomialWidget(body);
    else renderCritWidget(body);
  };
  $$('[data-lab]', container).forEach((b) => b.addEventListener('click', () => {
    kind = b.dataset.lab;
    paint();
  }));
  paint();
}

function renderNormalWidget(el) {
  const id = Math.random().toString(36).slice(2, 7);
  el.innerHTML = `<div class="lab-controls">
      <div class="lab-ctrl"><label for="nm-mu-${id}">均值 μ <span id="nm-mu-v-${id}">0.0</span></label><input id="nm-mu-${id}" type="range" min="-3" max="3" step="0.1" value="0"></div>
      <div class="lab-ctrl"><label for="nm-sg-${id}">标准差 σ <span id="nm-sg-v-${id}">1.0</span></label><input id="nm-sg-${id}" type="range" min="0.5" max="2.5" step="0.1" value="1"></div>
      <div class="lab-ctrl"><label for="nm-x-${id}">截断点 x <span id="nm-x-v-${id}">1.0</span></label><input id="nm-x-${id}" type="range" min="-6" max="6" step="0.1" value="1"></div>
    </div>
    <svg class="lab-svg" viewBox="0 0 600 220" role="img" aria-label="正态分布密度曲线与累计概率面积图"><title>正态分布密度曲线</title><g class="g"></g></svg>
    <div class="lab-readout"></div>`;
  const muEl = $(`#nm-mu-${id}`, el), sgEl = $(`#nm-sg-${id}`, el), xEl = $(`#nm-x-${id}`, el);
  const svgG = $('.g', el), readout = $('.lab-readout', el);

  const draw = () => {
    const mu = Number(muEl.value), sg = Number(sgEl.value), xv = Number(xEl.value);
    $(`#nm-mu-v-${id}`, el).textContent = mu.toFixed(1);
    $(`#nm-sg-v-${id}`, el).textContent = sg.toFixed(1);
    $(`#nm-x-v-${id}`, el).textContent = xv.toFixed(1);
    const W = 600, H = 220, padL = 38, padR = 20, padT = 18, padB = 34;
    const xMin = -6, xMax = 6;
    const sx = (x) => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
    const yMax = Math.max(0.45, normPDF(mu, mu, sg) * 1.15);
    const sy = (y) => H - padB - (y / yMax) * (H - padT - padB);
    const pts = [];
    const area = [];
    const steps = 180;
    for (let i = 0; i <= steps; i++) {
      const x = xMin + (i / steps) * (xMax - xMin);
      const y = normPDF(x, mu, sg);
      pts.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
      if (x <= xv) area.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
    }
    const baseY = sy(0);
    const cx = clamp(xv, xMin, xMax);
    if (area.length) {
      area.push(`${sx(cx).toFixed(1)},${sy(normPDF(cx, mu, sg)).toFixed(1)}`);
      area.push(`${sx(cx).toFixed(1)},${baseY.toFixed(1)}`);
      area.unshift(`${sx(xMin).toFixed(1)},${baseY.toFixed(1)}`);
    }
    const ticks = [-6, -4, -2, 0, 2, 4, 6].map((t) =>
      `<line x1="${sx(t)}" y1="${baseY}" x2="${sx(t)}" y2="${baseY + 5}" stroke="var(--ink-2)"/>` +
      `<text x="${sx(t)}" y="${baseY + 20}" text-anchor="middle" font-size="11" fill="var(--ink-2)">${t}</text>`
    ).join('');
    svgG.innerHTML =
      `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--ink-2)" stroke-width="1.2"/>` +
      ticks +
      (area.length > 2 ? `<polygon points="${area.join(' ')}" fill="var(--svg-fill)"/>` : '') +
      `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--brand)" stroke-width="2.5"/>` +
      `<line x1="${sx(cx)}" y1="${padT}" x2="${sx(cx)}" y2="${baseY}" stroke="var(--brand)" stroke-dasharray="4 3" stroke-width="1.6"/>` +
      `<text x="${sx(cx)}" y="${padT - 3}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--brand-ink)">x=${xv.toFixed(1)}</text>`;
    const z = (xv - mu) / sg;
    const p = normCDF(xv, mu, sg);
    readout.textContent = `标准化 z = (x − μ) / σ = ${z.toFixed(2)} ｜ 阴影面积 P(X ≤ ${xv.toFixed(1)}) = Φ(${z.toFixed(2)}) ≈ ${p.toFixed(4)} ｜ 右侧概率 ≈ ${(1 - p).toFixed(4)}`;
  };
  [muEl, sgEl, xEl].forEach((s) => s.addEventListener('input', draw));
  draw();
}

function renderBinomialWidget(el) {
  const id = Math.random().toString(36).slice(2, 7);
  el.innerHTML = `<div class="lab-controls">
      <div class="lab-ctrl"><label for="bn-n-${id}">试验次数 n <span id="bn-n-v-${id}">12</span></label><input id="bn-n-${id}" type="range" min="1" max="30" step="1" value="12"></div>
      <div class="lab-ctrl"><label for="bn-p-${id}">成功概率 p <span id="bn-p-v-${id}">0.40</span></label><input id="bn-p-${id}" type="range" min="0.05" max="0.95" step="0.05" value="0.4"></div>
    </div>
    <svg class="lab-svg" viewBox="0 0 600 220" role="img" aria-label="二项分布概率质量函数柱状图"><title>二项分布柱状图</title><g class="g"></g></svg>
    <div class="lab-readout"></div>`;
  const nEl = $(`#bn-n-${id}`, el), pEl = $(`#bn-p-${id}`, el);
  const svgG = $('.g', el), readout = $('.lab-readout', el);

  const draw = () => {
    const n = Number(nEl.value), p = Number(pEl.value);
    $(`#bn-n-v-${id}`, el).textContent = n;
    $(`#bn-p-v-${id}`, el).textContent = p.toFixed(2);
    const vals = Array.from({ length: n + 1 }, (_, k) => binomPMF(n, p, k));
    const maxP = Math.max(...vals, 0.05) * 1.15;
    const W = 600, H = 220, padL = 38, padR = 16, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const step = plotW / (n + 1);
    const barW = Math.max(4, step * 0.72);
    const baseY = H - padB;
    const bars = vals.map((v, k) => {
      const h = (v / maxP) * plotH;
      const x = padL + k * step + (step - barW) / 2;
      const labelEvery = n > 16 ? 2 : 1;
      const lbl = k % labelEvery === 0 ? `<text x="${x + barW / 2}" y="${baseY + 18}" text-anchor="middle" font-size="10" fill="var(--ink-2)">${k}</text>` : '';
      return `<rect x="${x.toFixed(1)}" y="${(baseY - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--brand)" opacity="0.82"><title>k=${k}, P=${v.toFixed(4)}</title></rect>${lbl}`;
    }).join('');
    const mu = n * p, varx = n * p * (1 - p);
    const kMax = vals.indexOf(Math.max(...vals));
    svgG.innerHTML = `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--ink-2)" stroke-width="1.2"/>${bars}`;
    readout.textContent = `期望 E(X) = np = ${mu.toFixed(2)} ｜ 方差 D(X) = np(1−p) = ${varx.toFixed(2)} ｜ 最可能取值 k = ${kMax}（P ≈ ${vals[kMax].toFixed(4)}）`;
  };
  [nEl, pEl].forEach((s) => s.addEventListener('input', draw));
  draw();
}

function renderCritWidget(el) {
  const id = Math.random().toString(36).slice(2, 7);
  el.innerHTML = `<div class="lab-controls">
      <div class="lab-ctrl"><label for="cr-d-${id}">分布类型</label>
        <select id="cr-d-${id}"><option value="z">标准正态 Z</option><option value="t">t(ν) 分布</option><option value="chi2">χ²(ν) 卡方分布</option></select>
      </div>
      <div class="lab-ctrl"><label for="cr-tail-${id}">检验方向</label>
        <select id="cr-tail-${id}"><option value="two">双侧检验（≠）</option><option value="right">右侧检验（&gt;）</option><option value="left">左侧检验（&lt;）</option></select>
      </div>
      <div class="lab-ctrl"><label for="cr-a-${id}">显著性水平 α <span id="cr-a-v-${id}">0.05</span></label><input id="cr-a-${id}" type="range" min="0.01" max="0.20" step="0.01" value="0.05"></div>
      <div class="lab-ctrl"><label for="cr-df-${id}">自由度 ν <span id="cr-df-v-${id}">10</span></label><input id="cr-df-${id}" type="range" min="2" max="30" step="1" value="10"></div>
    </div>
    <svg class="lab-svg" viewBox="0 0 600 220" role="img" aria-label="抽样分布密度曲线与假设检验拒绝域示意图"><title>假设检验拒绝域示意图</title><g class="g"></g></svg>
    <div class="lab-readout"></div>`;
  const dEl = $(`#cr-d-${id}`, el), tEl = $(`#cr-tail-${id}`, el), aEl = $(`#cr-a-${id}`, el), dfEl = $(`#cr-df-${id}`, el);
  const svgG = $('.g', el), readout = $('.lab-readout', el);

  const draw = () => {
    const dist = dEl.value, tail = tEl.value, alpha = Number(aEl.value), df = Number(dfEl.value);
    $(`#cr-a-v-${id}`, el).textContent = alpha.toFixed(2);
    $(`#cr-df-v-${id}`, el).textContent = dist === 'z' ? '—' : df;
    dfEl.disabled = dist === 'z';
    let pdf, cdf, xMin, xMax, cL = -Infinity, cR = Infinity;
    if (dist === 'z') {
      pdf = (x) => normPDF(x, 0, 1); cdf = (x) => normCDF(x, 0, 1); xMin = -4.2; xMax = 4.2;
      if (tail === 'two') { cR = normInvCDF(1 - alpha / 2); cL = -cR; }
      else if (tail === 'right') cR = normInvCDF(1 - alpha);
      else cL = normInvCDF(alpha);
    } else if (dist === 't') {
      pdf = (x) => tPDF(x, df); cdf = (x) => tCDF(x, df); xMin = -4.8; xMax = 4.8;
      if (tail === 'two') { cR = invCDFByBisect(cdf, 1 - alpha / 2, 0, 20); cL = -cR; }
      else if (tail === 'right') cR = invCDFByBisect(cdf, 1 - alpha, -10, 20);
      else cL = invCDFByBisect(cdf, alpha, -20, 10);
    } else {
      pdf = (x) => chi2PDF(x, df); cdf = (x) => chi2CDF(x, df); xMin = 0; xMax = Math.max(18, df + 4 * Math.sqrt(2 * df));
      if (tail === 'two') {
        cL = invCDFByBisect(cdf, alpha / 2, 0, xMax * 1.5);
        cR = invCDFByBisect(cdf, 1 - alpha / 2, 0, xMax * 1.5);
      } else if (tail === 'right') cR = invCDFByBisect(cdf, 1 - alpha, 0, xMax * 1.5);
      else cL = invCDFByBisect(cdf, alpha, 0, xMax * 1.5);
    }
    const W = 600, H = 220, padL = 34, padR = 20, padT = 18, padB = 34;
    const sx = (x) => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
    let yMax = 0.01;
    const N = 180;
    const curve = [];
    for (let i = 0; i <= N; i++) {
      const x = xMin + (i / N) * (xMax - xMin);
      const y = pdf(x);
      if (Number.isFinite(y) && y > yMax) yMax = y;
      curve.push([x, Number.isFinite(y) ? y : 0]);
    }
    yMax *= 1.15;
    const sy = (y) => H - padB - (y / yMax) * (H - padT - padB);
    const baseY = sy(0);
    const buildPoly = (cond) => {
      const pts = curve.filter(([x]) => cond(x));
      if (pts.length < 2) return '';
      const arr = [`${sx(pts[0][0]).toFixed(1)},${baseY.toFixed(1)}`];
      pts.forEach(([x, y]) => arr.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`));
      arr.push(`${sx(pts[pts.length - 1][0]).toFixed(1)},${baseY.toFixed(1)}`);
      return `<polygon points="${arr.join(' ')}" fill="var(--svg-rej)"/>`;
    };
    const polyL = Number.isFinite(cL) ? buildPoly((x) => x <= cL) : '';
    const polyR = Number.isFinite(cR) ? buildPoly((x) => x >= cR) : '';
    const linePts = curve.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ');
    const markLine = (cv, lbl) => Number.isFinite(cv) && cv >= xMin && cv <= xMax
      ? `<line x1="${sx(cv).toFixed(1)}" y1="${padT}" x2="${sx(cv).toFixed(1)}" y2="${baseY}" stroke="var(--bad)" stroke-dasharray="4 3" stroke-width="1.6"/>` +
        `<text x="${sx(cv).toFixed(1)}" y="${baseY + 18}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--bad)">${lbl}=${cv.toFixed(3)}</text>`
      : '';
    svgG.innerHTML =
      `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--ink-2)" stroke-width="1.2"/>` +
      polyL + polyR +
      `<polyline points="${linePts}" fill="none" stroke="var(--brand)" stroke-width="2.4"/>` +
      markLine(cL, '下临界') + markLine(cR, '上临界') +
      `<text x="${W - padR}" y="${padT + 10}" text-anchor="end" font-size="11" fill="var(--bad)">红色阴影 = 拒绝域（总面积 α = ${alpha.toFixed(2)}）</text>`;
    const parts = [];
    if (Number.isFinite(cL)) parts.push(`左临界值 = ${cL.toFixed(3)}`);
    if (Number.isFinite(cR)) parts.push(`右临界值 = ${cR.toFixed(3)}`);
    readout.textContent = `拒绝域边界：${parts.join(' ｜ ')} ｜ 统计量落入红色区域则拒绝 H₀（第一类错误率 ≤ ${alpha.toFixed(2)}）`;
  };
  [dEl, tEl, aEl, dfEl].forEach((c) => c.addEventListener('input', draw));
  draw();
}


// ---- 可插拔组件注册表（支持 custom-widgets.js 扩展） ----
const REGISTRY = new Map();
function isProbLabEnabled() {
  return Array.isArray(CFG.widgets) && CFG.widgets.includes('prob-dist-lab');
}
function initBuiltInWidgets() {
  if (!isProbLabEnabled()) return;
  REGISTRY.set('normal', { label: '正态 N(μ,σ²) 与 Φ(z)', render: renderNormalWidget, group: 'prob-dist-lab' });
  REGISTRY.set('binomial', { label: '二项 B(n,p)', render: renderBinomialWidget, group: 'prob-dist-lab' });
  REGISTRY.set('crit', { label: 'Z / t / χ² 拒绝域', render: renderCritWidget, group: 'prob-dist-lab' });
}
window.ReviewWidgets = {
  register(kind, spec) {
    if (kind && spec && typeof spec.render === 'function') {
      REGISTRY.set(kind, { label: spec.label || kind, render: spec.render, group: spec.group || 'custom' });
    }
  },
  has(kind) { return REGISTRY.has(kind); },
  list() { return Array.from(REGISTRY.entries()).map(([id, s]) => ({ id, ...s })); },
  enabled() { return REGISTRY.size > 0; },
  mount(container, initialKind) {
    const all = this.list();
    if (!container || !all.length) return false;
    let kind = REGISTRY.has(initialKind) ? initialKind : all[0].id;
    container.className = 'lab-box no-print';
    const heading = isProbLabEnabled() && all.every((x) => x.group === 'prob-dist-lab')
      ? '分布直觉实验室（拖动滑块实时看面积）'
      : '互动直觉实验室';
    container.innerHTML = `<div class="lab-head">
      <strong>${esc(heading)}</strong>
      <div class="row-wrap">${all.map((w) =>
        `<button type="button" class="pill ${w.id === kind ? 'pill-active' : ''}" data-lab="${esc(w.id)}">${esc(w.label)}</button>`
      ).join('')}</div>
    </div>
    <div id="lab-body-${Math.random().toString(36).slice(2, 7)}"></div>`;
    const body = container.lastElementChild;
    const paint = () => {
      $$('[data-lab]', container).forEach((b) => {
        const active = b.dataset.lab === kind;
        b.classList.toggle('pill-active', active);
        b.setAttribute('aria-pressed', active);
      });
      const spec = REGISTRY.get(kind);
      if (spec) spec.render(body);
    };
    $$('[data-lab]', container).forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.lab;
      paint();
    }));
    paint();
    return true;
  },
};
initBuiltInWidgets();
