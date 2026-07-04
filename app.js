/* The Ledger of a Warming World — scrollytelling charts.
   Three pinned d3 charts, each with a setStep() driven by scroll position.
   All animation is data transitioning between states; nothing decorative. */
(function () {
'use strict';

/* ── shared constants & helpers ─────────────────────────── */

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DUR = REDUCED ? 0 : 1200;

/* Custom cubic-bezier ease (CSS-style), solved with Newton–Raphson:
   taut on the way in, plush on the way out. */
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sampleX = t => ((ax * t + bx) * t + cx) * t;
  const sampleY = t => ((ay * t + by) * t + cy) * t;
  const sampleDX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    let t = x;
    for (let i = 0; i < 6; i++) {
      const e = sampleX(t) - x;
      if (Math.abs(e) < 1e-5) break;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sampleY(Math.max(0, Math.min(1, t)));
  };
}
const EASE = cubicBezier(0.7, 0, 0.16, 1);
const POP = REDUCED ? EASE : d3.easeBackOut.overshoot(1.35);   // the chewy one

const rootStyle = getComputedStyle(document.documentElement);
const C = {
  verm:  rootStyle.getPropertyValue('--vermilion').trim(),
  gray:  rootStyle.getPropertyValue('--data-gray').trim(),
  faded: rootStyle.getPropertyValue('--data-gray-2').trim(),
  ink:   rootStyle.getPropertyValue('--data-ink').trim(),
  ink2:  rootStyle.getPropertyValue('--ink-2').trim(),
  muted: rootStyle.getPropertyValue('--ink-3').trim(),
  paper: rootStyle.getPropertyValue('--paper').trim(),
};

const fmtYear  = d3.format('d');
const fmt2     = d3.format('.2f');
const fmtSign2 = d3.format('+.2f');
const fmtSign1 = v => (v === 0 ? '0' : d3.format('+.1f')(v));

const isMobile = () => window.matchMedia('(max-width: 56rem)').matches;
const chartHeight = () => isMobile()
  ? Math.max(220, Math.min(window.innerHeight * 0.36, 320))
  : Math.max(320, Math.min(window.innerHeight * 0.64, 560));

/* Tooltip: plain DOM, textContent only (labels are data, treat as untrusted). */
function makeTip(container) {
  const tip = document.createElement('div');
  tip.className = 'tip';
  container.appendChild(tip);
  return tip;
}
function showTip(tip, container, px, py, rows) {
  const wasHidden = !tip.classList.contains('is-visible');
  tip.replaceChildren();
  for (const r of rows) {
    const row = document.createElement('span');
    row.className = 'tip-row';
    if (r.key) {
      const k = document.createElement('span');
      k.className = 'tip-key' + (r.key === 'verm' ? ' verm' : '');
      row.appendChild(k);
    }
    if (r.val != null) {
      const v = document.createElement('span');
      v.className = 'tip-val' + (r.verm ? ' verm' : '');
      v.textContent = r.val;
      row.appendChild(v);
    }
    if (r.label != null) {
      const l = document.createElement('span');
      l.className = 'tip-label';
      l.textContent = (r.val != null ? ' ' : '') + r.label;
      row.appendChild(l);
    }
    tip.appendChild(row);
  }
  tip.classList.add('is-visible');
  const w = tip.offsetWidth, h = tip.offsetHeight, cw = container.clientWidth;
  let left = px + 16;
  if (left + w > cw - 2) left = px - w - 16;
  let top = py - h - 14;
  if (top < 2) top = py + 18;
  const place = `translate3d(${Math.max(2, left)}px, ${top}px, 0)`;
  if (wasHidden) {
    // appear in place with a soft scale pop, not a slide from the last spot
    tip.style.transition = 'none';
    tip.style.transform = place + ' scale(0.85)';
    tip.getBoundingClientRect();
    tip.style.transition = '';
  }
  tip.style.transform = place;
}

/* Crossfade a caption swap instead of snapping the text. */
function swapText(el, txt) {
  if (el.textContent === txt) return;
  if (REDUCED) { el.textContent = txt; return; }
  el.classList.add('is-swapping');
  setTimeout(() => {
    el.textContent = txt;
    el.classList.remove('is-swapping');
  }, 260);
}
function hideTip(tip) { tip.classList.remove('is-visible'); }

/* Annotations: [{id, steps, pos(), anchor, lines: [[{t, cls}]], leader()}].
   Re-joined on every render so positions track the current scales. */
function renderAnnos(g, specs, step, T) {
  const groups = g.selectAll('g.anno').data(specs, d => d.id)
    .join(enter => {
      const gr = enter.append('g').attr('class', 'anno').attr('opacity', 0);
      gr.append('path').attr('class', 'anno-leader');
      gr.append('text');
      return gr;
    });
  groups.each(function (d) {
    const gr = d3.select(this);
    const [tx, ty] = d.pos();
    const text = gr.select('text')
      .attr('transform', `translate(${tx},${ty})`)
      .attr('text-anchor', d.anchor || 'start');
    const lines = text.selectAll('tspan.line').data(d.lines);
    lines.exit().remove();
    // rebuild line tspans (cheap: a handful of annotations)
    text.selectAll('*').remove();
    d.lines.forEach((segs, i) => {
      const lineT = text.append('tspan').attr('class', 'line')
        .attr('x', 0).attr('dy', i === 0 ? 0 : '1.35em');
      segs.forEach(s => {
        lineT.append('tspan').attr('class', s.cls || 'anno-text').text(s.t);
      });
    });
    const leader = gr.select('path.anno-leader');
    if (d.leader) {
      const pts = d.leader();
      leader.attr('d', 'M' + pts.map(p => p.join(',')).join('L')).attr('display', null);
    } else {
      leader.attr('display', 'none');
    }
  });
  T(groups)
    .attr('opacity', d => (d.steps.includes(step) ? 1 : 0))
    .attr('transform', d => (d.steps.includes(step) ? 'translate(0,0)' : 'translate(0,16)'));
  groups.style('pointer-events', 'none');
}

/* One overlay per chart: crosshair pointer + keyboard arrows. */
function attachHover(svg, overlayBox, opts) {
  const overlay = svg.append('rect')
    .attr('fill', 'transparent')
    .attr('tabindex', 0)
    .attr('role', 'application')
    .attr('aria-label', opts.ariaLabel)
    .style('outline', 'none')
    .style('cursor', 'crosshair');
  let idx = null;
  function setBox() {
    const b = overlayBox();
    overlay.attr('x', b.x).attr('y', b.y).attr('width', b.w).attr('height', b.h);
  }
  overlay.on('pointermove', function (ev) {
    const [mx, my] = d3.pointer(ev, svg.node());
    idx = opts.fromPointer(mx, my);
    if (idx != null) opts.show(idx); else opts.hide();
  });
  overlay.on('pointerleave', () => { idx = null; opts.hide(); });
  overlay.on('blur', () => { idx = null; opts.hide(); });
  overlay.on('keydown', function (ev) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const n = opts.count();
    if (idx == null) idx = n - 1;
    else idx = Math.max(0, Math.min(n - 1, idx + (ev.key === 'ArrowRight' ? 1 : -1)));
    opts.show(idx);
  });
  return { setBox, refresh: () => { if (idx != null) opts.show(idx); }, clear: () => { idx = null; opts.hide(); } };
}

/* ═════════════════════ CHART 1 · TEMPERATURE ════════════ */

function tempChart() {
  const container = document.querySelector('#chart-temp');
  const tip = makeTip(container);
  const svg = d3.select(container).append('svg');
  const M = { t: 34, r: 14, b: 30, l: 42 };

  const decades = d3.groups(TEMP, d => Math.floor(d.year / 10) * 10)
    .map(([dec, vals]) => ({
      dec, start: dec, end: Math.min(dec + 10, 2025),
      avg: d3.mean(vals, v => v.anom), n: vals.length,
    }));
  const decOf = new Map();
  decades.forEach(D => { for (let y = D.start; y < D.end; y++) decOf.set(y, D); });
  const top10 = new Set([...TEMP].sort((a, b) => b.anom - a.anom).slice(0, 10).map(d => d.year));

  const x = d3.scaleLinear().domain([1879, 2025.5]);
  const y = d3.scaleLinear().domain([-0.6, 1.45]);

  const gGrid = svg.append('g');
  const gX = svg.append('g');
  const baseline = svg.append('line').attr('class', 'axis-baseline');
  const zero = svg.append('line').attr('class', 'zero-line');
  const zeroLabel = svg.append('text').attr('class', 'axis-label').attr('text-anchor', 'end')
    .text('0 = 1951–1980 average');
  const gBars = svg.append('g');
  const pathAll = svg.append('path').attr('fill', 'none')
    .attr('stroke', C.ink).attr('stroke-width', 2)
    .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  const pathPost = svg.append('path').attr('fill', 'none')
    .attr('stroke', C.verm).attr('stroke-width', 2.25)
    .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
    .attr('opacity', 0);
  const focusDot = svg.append('circle').attr('r', 4.5).attr('fill', C.verm)
    .attr('stroke', C.paper).attr('stroke-width', 2).attr('opacity', 0);
  const crosshair = svg.append('line').attr('class', 'crosshair').attr('opacity', 0);
  const gAnno = svg.append('g');

  const line = d3.line().x(d => x(d.year)).y(d => y(d.anom));
  let W = 0, H = 0, step = 0, hoverBar = null;

  const barW = () => Math.max(1.2, (x(2024) - x(1880)) / 144 - 1);
  const barX = d => x(d.year) - barW() / 2;
  const yTop = v => (v >= 0 ? y(v) : y(0));
  const yLen = v => Math.abs(y(v) - y(0));

  const ANNOS = [
    { id: 'break', steps: [1], anchor: 'end',
      pos: () => [x(1966), y(1.18)],
      lines: [
        [{ t: 'After 1970:' }],
        [{ t: '+0.2 °C / decade', cls: 'anno-val anno-verm' }],
      ],
      leader: () => [[x(1970), y(1.3)], [x(1970), y(0.12)]] },
    { id: 'y2024', steps: [2], anchor: 'end',
      pos: () => [x(2014), y(1.28) + 4],
      lines: [[{ t: '2024 ', cls: 'anno-val' }, { t: ' +1.28 °C', cls: 'anno-val anno-verm' }]],
      leader: () => [[x(2015), y(1.28)], [x(2023.2), y(1.28)]] },
    { id: 'y1976', steps: [2], anchor: 'middle',
      pos: () => [x(1976), y(-0.42)],
      lines: [[{ t: '1976 ', cls: 'anno-val' }, { t: ' last cooler year' }]],
      leader: () => [[x(1976), y(-0.36)], [x(1976), y(-0.14)]] },
    { id: 'top10', steps: [3], anchor: 'end',
      pos: () => [x(2012.5), y(1.4) + 4],
      lines: [[{ t: 'the 10 warmest ', cls: 'anno-strong' }, { t: '= 2015–2024', cls: 'anno-val' }]],
      leader: () => [[x(2014.6), y(1.4)], [x(2014.6), y(1.36)], [x(2024.4), y(1.36)], [x(2024.4), y(1.4)]] },
    { id: 'dec2020', steps: [4], anchor: 'end',
      pos: () => [x(2014), y(1.04) + 4],
      lines: [[{ t: '2020s ', cls: 'anno-val' }, { t: ' +1.04 °C', cls: 'anno-val anno-verm' }]],
      leader: () => [[x(2015), y(1.04)], [x(2019.4), y(1.04)]] },
  ];

  gBars.selectAll('rect').data(TEMP, d => d.year).join('rect')
    .attr('shape-rendering', 'crispEdges');

  function layout() {
    W = container.clientWidth;
    H = chartHeight();
    svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    x.range([M.l, W - M.r]);
    y.range([H - M.b, M.t]);
    render(false);
  }

  function render(animate) {
    if (!animate) svg.selectAll('*').interrupt('step');
    const tr = svg.transition('step').duration(animate ? DUR : 0).ease(EASE);
    const T = sel => (animate ? sel.transition(tr) : sel);

    T(gGrid).call(d3.axisLeft(y).ticks(5).tickFormat(fmtSign1)
      .tickSize(-(W - M.l - M.r)).tickPadding(9))
      .attr('transform', `translate(${M.l},0)`);
    T(gX).call(d3.axisBottom(x).ticks(Math.max(4, Math.min(8, W / 110)))
      .tickFormat(fmtYear).tickSize(0).tickPadding(10))
      .attr('transform', `translate(0,${H - M.b})`);
    baseline.attr('x1', M.l).attr('x2', W - M.r).attr('y1', H - M.b).attr('y2', H - M.b);
    zero.attr('x1', M.l).attr('x2', W - M.r).attr('y1', y(0)).attr('y2', y(0));
    zeroLabel.attr('x', W - M.r - 2).attr('y', y(0) + 14);

    // the line: full record, then the post-1970 era in vermilion over a muted base
    const lineHidden = step >= 2;
    pathAll.attr('d', line(TEMP));
    pathPost.attr('d', line(TEMP.filter(d => d.year >= 1970)));
    T(pathAll)
      .attr('stroke', step === 1 ? C.gray : C.ink)
      .attr('opacity', lineHidden ? 0 : 1);
    T(pathPost).attr('opacity', step === 1 ? 1 : 0);
    pathAll.style('pointer-events', 'none');
    pathPost.style('pointer-events', 'none');

    // the bars: annual columns (steps 2–3) that merge into decades (step 4)
    const bars = gBars.selectAll('rect');
    const show = step >= 2;
    if (step === 4) {
      // merge into decades, sweeping left → right
      const DT = animate
        ? bars.transition(tr).delay(d => (decOf.get(d.year).start - 1880) / 10 * 42)
        : bars;
      DT
        .attr('x', d => x(decOf.get(d.year).start) + 1)
        .attr('width', d => x(decOf.get(d.year).end) - x(decOf.get(d.year).start) - 2)
        .attr('y', d => yTop(decOf.get(d.year).avg))
        .attr('height', d => Math.max(0.5, yLen(decOf.get(d.year).avg)))
        .attr('fill', d => (decOf.get(d.year).avg >= 0 ? C.verm : C.gray))
        .attr('opacity', 1);
    } else {
      // annual columns, growing in with a left → right sweep
      const AT = animate
        ? bars.transition(tr).delay((d, i) => (show ? Math.min(i * 3.6, 540) : 0))
        : bars;
      AT
        .attr('x', barX)
        .attr('width', barW())
        .attr('y', d => (show ? yTop(d.anom) : y(0)))
        .attr('height', d => (show ? Math.max(0.5, yLen(d.anom)) : 0))
        .attr('fill', d => {
          if (step === 3) return top10.has(d.year) ? C.verm : C.faded;
          return d.anom >= 0 ? C.verm : C.gray;
        })
        .attr('opacity', show ? 1 : 0);
    }
    bars.style('pointer-events', 'none');

    renderAnnos(gAnno, ANNOS, step, T);
    hover.setBox();
    hover.clear();
  }

  function clearBarHover() {
    if (hoverBar) { hoverBar.attr('stroke', null); hoverBar = null; }
  }
  const hover = attachHover(svg, () => ({ x: M.l, y: M.t, w: W - M.l - M.r, h: H - M.t - M.b }), {
    ariaLabel: 'Global temperature chart. Use left and right arrow keys to read values.',
    count: () => TEMP.length,
    fromPointer: (mx) => {
      const year = Math.round(x.invert(mx));
      return Math.max(0, Math.min(TEMP.length - 1, year - 1880));
    },
    show: (i) => {
      const d = TEMP[i];
      clearBarHover();
      if (step === 4) {
        const D = decOf.get(d.year);
        const px = (x(D.start) + x(D.end)) / 2;
        crosshair.attr('opacity', 0);
        focusDot.attr('opacity', 0);
        gBars.selectAll('rect').filter(b => decOf.get(b.year) === D)
          .attr('stroke', C.ink).attr('stroke-width', 1);
        hoverBar = gBars.selectAll('rect').filter(b => decOf.get(b.year) === D);
        showTip(tip, container, px, yTop(D.avg), [
          { label: `${D.start}s${D.n < 10 ? ' (to date)' : ''}` },
          { key: 'verm', val: `${fmtSign2(D.avg)} °C`, verm: D.avg >= 0, label: 'decade avg' },
        ]);
      } else {
        const px = x(d.year), py = y(d.anom);
        crosshair.attr('opacity', 1)
          .attr('x1', px).attr('x2', px).attr('y1', M.t).attr('y2', H - M.b);
        const lineStep = step < 2;
        focusDot.attr('opacity', lineStep ? 1 : 0).attr('cx', px).attr('cy', py);
        if (!lineStep) {
          hoverBar = gBars.selectAll('rect').filter(b => b.year === d.year)
            .attr('stroke', C.ink).attr('stroke-width', 1);
        }
        showTip(tip, container, px, lineStep ? py : yTop(d.anom), [
          { label: String(d.year) },
          { key: d.anom >= 0 ? 'verm' : 'ink', val: `${fmtSign2(d.anom)} °C`, verm: d.anom >= 0 },
        ]);
      }
    },
    hide: () => {
      crosshair.attr('opacity', 0);
      focusDot.attr('opacity', 0);
      clearBarHover();
      hideTip(tip);
    },
  });

  layout();
  return {
    layout,
    setStep(s) { if (s !== step) { step = s; render(true); } },
  };
}

/* ═════════════════════ CHART 2 · CO₂ ════════════════════ */

function co2Chart() {
  const container = document.querySelector('#chart-co2');
  const tip = makeTip(container);
  const svg = d3.select(container).append('svg');
  const M = { t: 34, r: 16, b: 34, l: 46 };
  const title = document.getElementById('co2-title');
  const sub = document.getElementById('co2-sub');
  const TITLES = [
    ['Atmospheric CO₂ at Mauna Loa', 'Annual mean, parts per million · hover for values'],
    ['How fast CO₂ is rising', 'Average annual growth by decade, ppm per year'],
    ['CO₂ vs. global temperature, 1959–2024', 'Each dot is one year · hover for values'],
  ];

  const tempByYear = new Map(TEMP.map(d => [d.year, d.anom]));
  const co2ByYear = new Map(CO2.map(d => [d.year, d.ppm]));
  const growth = [];
  for (let dec = 1960; dec <= 2020; dec += 10) {
    const end = Math.min(dec + 10, 2024);
    const rate = (co2ByYear.get(end) - co2ByYear.get(dec)) / (end - dec);
    growth.push({ dec, start: dec, end: dec + 10 > 2024 ? 2025 : dec + 10, rate, partial: dec + 10 > 2024 });
  }
  const SCAT = CO2.map(d => ({ year: d.year, ppm: d.ppm, anom: tempByYear.get(d.year) }));

  const xYear = d3.scaleLinear().domain([1958, 2025.5]);
  const yPpm  = d3.scaleLinear().domain([310, 432]);
  const yG    = d3.scaleLinear().domain([0, 3]);
  const xPpm  = d3.scaleLinear().domain([312, 430]);
  const yAnom = d3.scaleLinear().domain([-0.35, 1.4]);

  const gGrid = svg.append('g');
  const gX = svg.append('g');
  const baseline = svg.append('line').attr('class', 'axis-baseline');
  const yLabel = svg.append('text').attr('class', 'axis-label').attr('text-anchor', 'start');
  const xLabel = svg.append('text').attr('class', 'axis-label').attr('text-anchor', 'end').attr('opacity', 0)
    .text('CO₂ (ppm) →');
  const area = svg.append('path').attr('fill', C.verm).attr('fill-opacity', 0.07);
  const pathLine = svg.append('path').attr('fill', 'none')
    .attr('stroke', C.ink).attr('stroke-width', 2)
    .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  const gBars = svg.append('g');
  const gBarLabels = svg.append('g');
  const gDots = svg.append('g');
  const crosshair = svg.append('line').attr('class', 'crosshair').attr('opacity', 0);
  const focusDot = svg.append('circle').attr('r', 4.5).attr('fill', C.verm)
    .attr('stroke', C.paper).attr('stroke-width', 2).attr('opacity', 0);
  const gAnno = svg.append('g');

  const line = d3.line().x(d => xYear(d.year)).y(d => yPpm(d.ppm));
  let W = 0, H = 0, step = 0, hoverBar = null, hoverDot = null, delaunay = null;

  gBars.selectAll('rect').data(growth, d => d.dec).join('rect')
    .attr('fill', C.gray).attr('shape-rendering', 'crispEdges');
  gBarLabels.selectAll('text').data(growth, d => d.dec).join('text')
    .attr('class', 'anno-val').attr('text-anchor', 'middle').attr('opacity', 0);
  gDots.selectAll('circle').data(SCAT, d => d.year).join('circle')
    .attr('stroke', C.paper).attr('stroke-width', 1.5).attr('opacity', 0);

  const ANNOS = [
    { id: 'start', steps: [0], anchor: 'start',
      pos: () => [xYear(1961.2), yPpm(330)],
      lines: [[{ t: '1959 ', cls: 'anno-val' }, { t: ' 315.98 ppm', cls: 'anno-val' }]],
      leader: () => [[xYear(1960.8), yPpm(328)], [xYear(1959.2), yPpm(317.5)]] },
    { id: 'end', steps: [0], anchor: 'end',
      pos: () => [xYear(2021.5), yPpm(424) + 4],
      lines: [[{ t: '2024 ', cls: 'anno-val' }, { t: ' 424.61 ppm', cls: 'anno-val anno-verm' }]],
      leader: () => [[xYear(2022), yPpm(424.61)], [xYear(2023.4), yPpm(424.61)]] },
    { id: 'triple', steps: [1], anchor: 'start',
      pos: () => [xYear(1961), yG(2.8)],
      lines: [
        [{ t: 'Annual growth nearly tripled:', cls: 'anno-strong' }],
        [{ t: '0.88 → 2.60 ppm / yr', cls: 'anno-val anno-verm' }],
      ] },
    { id: 's1959', steps: [2], anchor: 'start',
      pos: () => [xPpm(316) + 8, yAnom(0.03) - 10],
      lines: [[{ t: '1959', cls: 'anno-val' }]] },
    { id: 's1998', steps: [2], anchor: 'start',
      pos: () => [xPpm(366.84) + 9, yAnom(0.61) - 6],
      lines: [[{ t: '1998', cls: 'anno-val' }]] },
    { id: 's2024', steps: [2], anchor: 'end',
      pos: () => [xPpm(424.61) - 10, yAnom(1.28) + 4],
      lines: [[{ t: '2024', cls: 'anno-val' }]] },
  ];

  function layout() {
    W = container.clientWidth;
    H = chartHeight();
    svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    [xYear, xPpm].forEach(s => s.range([M.l, W - M.r]));
    [yPpm, yG, yAnom].forEach(s => s.range([H - M.b, M.t]));
    render(false);
  }

  function render(animate) {
    if (!animate) svg.selectAll('*').interrupt('step');
    const tr = svg.transition('step').duration(animate ? DUR : 0).ease(EASE);
    const T = sel => (animate ? sel.transition(tr) : sel);

    const yScale = step === 0 ? yPpm : step === 1 ? yG : yAnom;
    const xScale = step === 2 ? xPpm : xYear;
    T(gGrid).call(d3.axisLeft(yScale)
      .ticks(5).tickFormat(step === 2 ? fmtSign1 : step === 1 ? d3.format('.1f') : fmtYear)
      .tickSize(-(W - M.l - M.r)).tickPadding(9))
      .attr('transform', `translate(${M.l},0)`);
    T(gX).call(d3.axisBottom(xScale).ticks(Math.max(4, Math.min(8, W / 110)))
      .tickFormat(fmtYear).tickSize(0).tickPadding(10))
      .attr('transform', `translate(0,${H - M.b})`);
    baseline.attr('x1', M.l).attr('x2', W - M.r).attr('y1', H - M.b).attr('y2', H - M.b);
    yLabel.attr('x', M.l + 6).attr('y', M.t - 12)
      .text(step === 0 ? 'ppm' : step === 1 ? 'ppm / yr' : 'temp. anomaly (°C)');
    T(xLabel).attr('x', W - M.r).attr('y', H - M.b - 10).attr('opacity', step === 2 ? 1 : 0);

    // the Keeling curve (step 0)
    if (step === 0) {
      pathLine.attr('d', line(CO2));
      area.attr('d', d3.area().x(d => xYear(d.year)).y0(H - M.b).y1(d => yPpm(d.ppm))(CO2));
    }
    T(pathLine).attr('opacity', step === 0 ? 1 : 0);
    T(area).attr('opacity', step === 0 ? 1 : 0);
    pathLine.style('pointer-events', 'none');
    area.style('pointer-events', 'none');

    // decade growth bars (step 1), rising one decade at a time
    const bars = gBars.selectAll('rect');
    const GT = animate
      ? bars.transition(tr).delay((d, i) => (step === 1 ? i * 95 : 0))
      : bars;
    GT
      .attr('x', d => xYear(d.start) + 1)
      .attr('width', d => xYear(d.end) - xYear(d.start) - 2)
      .attr('y', d => (step === 1 ? yG(d.rate) : H - M.b))
      .attr('height', d => (step === 1 ? H - M.b - yG(d.rate) : 0))
      .attr('fill', d => (d.dec >= 2010 ? C.verm : C.gray))
      .attr('opacity', step === 1 ? 1 : 0);
    bars.style('pointer-events', 'none');
    const barLabels = gBarLabels.selectAll('text')
      .text(d => fmt2(d.rate))
      .attr('fill', d => (d.dec >= 2010 ? C.verm : C.ink2));
    const LT = animate
      ? barLabels.transition(tr).delay((d, i) => (step === 1 ? i * 95 : 0))
      : barLabels;
    LT
      .attr('x', d => (xYear(d.start) + xYear(d.end)) / 2)
      .attr('y', d => yG(d.rate) - 8)
      .attr('opacity', step === 1 ? 1 : 0);

    // scatter (step 2): dots rest on the Keeling curve, then fly to (ppm, temp)
    // with a slight overshoot so the settle reads springy, not mechanical
    const dots = gDots.selectAll('circle');
    const ST = animate
      ? dots.transition(tr)
          .ease(step === 2 ? POP : EASE)
          .delay((d, i) => (step === 2 ? i * 8 : 0))
      : dots;
    ST
      .attr('cx', d => (step === 2 ? xPpm(d.ppm) : xYear(d.year)))
      .attr('cy', d => (step === 2 ? yAnom(d.anom) : yPpm(d.ppm)))
      .attr('r', d => (d.year >= 2015 ? 5 : 3.6))
      .attr('fill', d => (d.year >= 2015 ? C.verm : C.gray))
      .attr('opacity', step === 2 ? 1 : 0);
    dots.style('pointer-events', 'none');
    delaunay = step === 2
      ? d3.Delaunay.from(SCAT, d => xPpm(d.ppm), d => yAnom(d.anom))
      : null;

    const [t, s] = TITLES[step];
    swapText(title, t);
    swapText(sub, s);

    renderAnnos(gAnno, ANNOS, step, T);
    hover.setBox();
    hover.clear();
  }

  function clearMarkHover() {
    if (hoverBar) { hoverBar.attr('stroke', null); hoverBar = null; }
    if (hoverDot) { hoverDot.attr('stroke', C.paper).attr('stroke-width', 1.5); hoverDot = null; }
  }
  const hover = attachHover(svg, () => ({ x: M.l, y: M.t, w: W - M.l - M.r, h: H - M.t - M.b }), {
    ariaLabel: 'Carbon dioxide chart. Use left and right arrow keys to read values.',
    count: () => (step === 1 ? growth.length : SCAT.length),
    fromPointer: (mx, my) => {
      if (step === 1) {
        const year = xYear.invert(mx);
        const i = growth.findIndex(g => year >= g.start && year < g.end);
        return i === -1 ? (year < 1960 ? 0 : growth.length - 1) : i;
      }
      if (step === 2) return delaunay ? delaunay.find(mx, my) : null;
      const year = Math.round(xYear.invert(mx));
      return Math.max(0, Math.min(SCAT.length - 1, year - 1959));
    },
    show: (i) => {
      clearMarkHover();
      if (step === 1) {
        const g = growth[i];
        const px = (xYear(g.start) + xYear(g.end)) / 2;
        crosshair.attr('opacity', 0); focusDot.attr('opacity', 0);
        hoverBar = gBars.selectAll('rect').filter(b => b.dec === g.dec)
          .attr('stroke', C.ink).attr('stroke-width', 1);
        showTip(tip, container, px, yG(g.rate), [
          { label: `${g.dec}s${g.partial ? ' (to date)' : ''}` },
          { key: g.dec >= 2010 ? 'verm' : 'ink', val: `+${fmt2(g.rate)} ppm / yr`, verm: g.dec >= 2010 },
        ]);
      } else if (step === 2) {
        const d = SCAT[i];
        const px = xPpm(d.ppm), py = yAnom(d.anom);
        crosshair.attr('opacity', 0); focusDot.attr('opacity', 0);
        hoverDot = gDots.selectAll('circle').filter(b => b.year === d.year)
          .attr('stroke', C.ink).attr('stroke-width', 2);
        showTip(tip, container, px, py, [
          { label: String(d.year) },
          { key: 'ink', val: `${fmt2(d.ppm)} ppm`, label: 'CO₂' },
          { key: d.anom >= 0 ? 'verm' : 'ink', val: `${fmtSign2(d.anom)} °C`, verm: d.anom >= 0, label: 'temp.' },
        ]);
      } else {
        const d = SCAT[i];
        const px = xYear(d.year), py = yPpm(d.ppm);
        crosshair.attr('opacity', 1)
          .attr('x1', px).attr('x2', px).attr('y1', M.t).attr('y2', H - M.b);
        focusDot.attr('opacity', 1).attr('cx', px).attr('cy', py);
        showTip(tip, container, px, py, [
          { label: String(d.year) },
          { key: 'verm', val: `${fmt2(d.ppm)} ppm`, verm: true },
        ]);
      }
    },
    hide: () => {
      crosshair.attr('opacity', 0);
      focusDot.attr('opacity', 0);
      clearMarkHover();
      hideTip(tip);
    },
  });

  layout();
  return {
    layout,
    setStep(s) { if (s !== step) { step = s; render(true); } },
  };
}

/* ═════════════════════ CHART 3 · SEA ICE ════════════════ */

function iceChart() {
  const container = document.querySelector('#chart-ice');
  const tip = makeTip(container);
  const svg = d3.select(container).append('svg');
  const M = { t: 34, r: 16, b: 30, l: 42 };
  const title = document.getElementById('ice-title');
  const sub = document.getElementById('ice-sub');
  const TITLES = [
    ['Arctic sea‑ice extent, September minimum', 'Millions of km² · hover for values'],
    ['Arctic sea‑ice extent, September minimum', 'Millions of km² · hover for values'],
    ['September ice, measured as loss', 'Departure from the 1979–1992 average, millions of km²'],
  ];

  const REF = d3.mean(ICE.filter(d => d.year <= 1992), d => d.extent); // ≈ 7.09
  const DEV = ICE.map(d => ({ year: d.year, extent: d.extent, dev: d.extent - REF }));

  const x = d3.scaleLinear().domain([1978, 2025.5]);
  const yExt = d3.scaleLinear().domain([0, 8.2]);
  const yDev = d3.scaleLinear().domain([-4, 1.2]);

  const gGrid = svg.append('g');
  const gX = svg.append('g');
  const baseline = svg.append('line').attr('class', 'axis-baseline');
  const gBars = svg.append('g');
  const pathLine = svg.append('path').attr('fill', 'none')
    .attr('stroke', C.ink).attr('stroke-width', 2)
    .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  const refLine = svg.append('line').attr('class', 'zero-line').attr('opacity', 0);
  const refLabel = svg.append('text').attr('class', 'axis-label').attr('text-anchor', 'end')
    .attr('opacity', 0);
  const dot2012 = svg.append('circle').attr('r', 5).attr('fill', C.verm)
    .attr('stroke', C.paper).attr('stroke-width', 2).attr('opacity', 0);
  const dotEnd = svg.append('circle').attr('r', 4).attr('fill', C.ink)
    .attr('stroke', C.paper).attr('stroke-width', 2);
  const focusDot = svg.append('circle').attr('r', 4.5).attr('fill', C.verm)
    .attr('stroke', C.paper).attr('stroke-width', 2).attr('opacity', 0);
  const crosshair = svg.append('line').attr('class', 'crosshair').attr('opacity', 0);
  const gAnno = svg.append('g');

  const line = d3.line().x(d => x(d.year)).y(d => yExt(d.extent));
  let W = 0, H = 0, step = 0, hoverBar = null;

  const barW = () => Math.max(2, (x(2024) - x(1979)) / 45 - 2);

  gBars.selectAll('rect').data(DEV, d => d.year).join('rect')
    .attr('shape-rendering', 'crispEdges');

  const ANNOS = [
    { id: 'first', steps: [0], anchor: 'start',
      pos: () => [x(1979.6), yExt(8.05)],
      lines: [[{ t: '1979 ', cls: 'anno-val' }, { t: ' 7.05', cls: 'anno-val' }]],
      leader: () => [[x(1979.05), yExt(7.95)], [x(1979.05), yExt(7.25)]] },
    { id: 'last', steps: [0, 1], anchor: 'end',
      pos: () => [x(2024.6), yExt(4.28) + 34],
      lines: [[{ t: '2024 ', cls: 'anno-val' }, { t: ' 4.28', cls: 'anno-val' }]],
      leader: () => [[x(2024.2), yExt(4.28) + 24], [x(2024), yExt(4.28) + 6]] },
    { id: 'rec', steps: [1], anchor: 'middle',
      pos: () => [x(2012), yExt(3.39) + 24],
      lines: [
        [{ t: '2012 ', cls: 'anno-val' }, { t: ' 3.39', cls: 'anno-val anno-verm' }],
        [{ t: 'record low' }],
      ],
      leader: () => [[x(2012), yExt(3.39) + 14], [x(2012), yExt(3.39) + 7]] },
    { id: 'rec2', steps: [2], anchor: 'middle',
      pos: () => [x(2012), yDev(-3.70) + 16],
      lines: [[{ t: '2012 ', cls: 'anno-val' }, { t: ' −3.70', cls: 'anno-val anno-verm' }]],
      leader: null },
    { id: 'sum', steps: [2], anchor: 'start',
      pos: () => [x(1980), yDev(-2.6)],
      lines: [
        [{ t: 'Recent Septembers run', cls: 'anno-strong' }],
        [{ t: '≈ 2.8 M km² below', cls: 'anno-val anno-verm' }],
        [{ t: 'the early-satellite average' }],
      ] },
  ];

  function layout() {
    W = container.clientWidth;
    H = chartHeight();
    svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    x.range([M.l, W - M.r]);
    [yExt, yDev].forEach(s => s.range([H - M.b, M.t]));
    render(false);
  }

  function render(animate) {
    if (!animate) svg.selectAll('*').interrupt('step');
    const tr = svg.transition('step').duration(animate ? DUR : 0).ease(EASE);
    const T = sel => (animate ? sel.transition(tr) : sel);

    const yScale = step === 2 ? yDev : yExt;
    T(gGrid).call(d3.axisLeft(yScale).ticks(5)
      .tickFormat(step === 2 ? fmtSign1 : fmtYear)
      .tickSize(-(W - M.l - M.r)).tickPadding(9))
      .attr('transform', `translate(${M.l},0)`);
    T(gX).call(d3.axisBottom(x).ticks(Math.max(4, Math.min(8, W / 110)))
      .tickFormat(fmtYear).tickSize(0).tickPadding(10))
      .attr('transform', `translate(0,${H - M.b})`);
    baseline.attr('x1', M.l).attr('x2', W - M.r).attr('y1', H - M.b).attr('y2', H - M.b);

    // the extent line (steps 0–1)
    const lineHidden = step === 2;
    pathLine.attr('d', line(ICE));
    T(pathLine).attr('opacity', lineHidden ? 0 : 1);
    pathLine.style('pointer-events', 'none');
    T(dotEnd).attr('cx', x(2024)).attr('cy', yExt(4.28)).attr('opacity', lineHidden ? 0 : 1);
    T(dot2012).attr('cx', x(2012)).attr('cy', yExt(3.39)).attr('opacity', step === 1 ? 1 : 0);

    // the reference line: early-satellite average, morphs into the zero of step 2
    const refY = step === 2 ? yDev(0) : yExt(REF);
    T(refLine).attr('x1', M.l).attr('x2', W - M.r).attr('y1', refY).attr('y2', refY)
      .attr('opacity', step >= 1 ? 1 : 0);
    refLabel.text(`1979–1992 average · ${fmt2(REF)}`);
    T(refLabel).attr('x', W - M.r - 2).attr('y', refY - 7)
      .attr('opacity', step >= 1 ? 1 : 0);

    // deviation bars (step 2), sweeping left → right
    const bars = gBars.selectAll('rect');
    const show = step === 2;
    const BT = animate
      ? bars.transition(tr).delay((d, i) => (show ? Math.min(i * 11, 480) : 0))
      : bars;
    BT
      .attr('x', d => x(d.year) - barW() / 2)
      .attr('width', barW())
      .attr('y', d => (show ? (d.dev >= 0 ? yDev(d.dev) : yDev(0)) : yExt(REF)))
      .attr('height', d => (show ? Math.abs(yDev(d.dev) - yDev(0)) : 0))
      .attr('fill', d => (d.dev < 0 ? C.verm : C.gray))
      .attr('opacity', show ? 1 : 0);
    bars.style('pointer-events', 'none');

    const [t, s] = TITLES[step];
    swapText(title, t);
    swapText(sub, s);

    renderAnnos(gAnno, ANNOS, step, T);
    hover.setBox();
    hover.clear();
  }

  function clearBarHover() {
    if (hoverBar) { hoverBar.attr('stroke', null); hoverBar = null; }
  }
  const hover = attachHover(svg, () => ({ x: M.l, y: M.t, w: W - M.l - M.r, h: H - M.t - M.b }), {
    ariaLabel: 'Arctic sea ice chart. Use left and right arrow keys to read values.',
    count: () => DEV.length,
    fromPointer: (mx) => {
      const year = Math.round(x.invert(mx));
      return Math.max(0, Math.min(DEV.length - 1, year - 1979));
    },
    show: (i) => {
      const d = DEV[i];
      clearBarHover();
      const px = x(d.year);
      if (step === 2) {
        crosshair.attr('opacity', 0); focusDot.attr('opacity', 0);
        hoverBar = gBars.selectAll('rect').filter(b => b.year === d.year)
          .attr('stroke', C.ink).attr('stroke-width', 1);
        showTip(tip, container, px, d.dev >= 0 ? yDev(d.dev) : yDev(0), [
          { label: String(d.year) },
          { key: d.dev < 0 ? 'verm' : 'ink', val: `${fmtSign2(d.dev)} M km²`, verm: d.dev < 0, label: 'vs 1979–92' },
        ]);
      } else {
        const py = yExt(d.extent);
        crosshair.attr('opacity', 1)
          .attr('x1', px).attr('x2', px).attr('y1', M.t).attr('y2', H - M.b);
        focusDot.attr('opacity', 1).attr('cx', px).attr('cy', py);
        showTip(tip, container, px, py, [
          { label: String(d.year) },
          { key: 'ink', val: `${fmt2(d.extent)} M km²` },
        ]);
      }
    },
    hide: () => {
      crosshair.attr('opacity', 0);
      focusDot.attr('opacity', 0);
      clearBarHover();
      hideTip(tip);
    },
  });

  layout();
  return {
    layout,
    setStep(s) { if (s !== step) { step = s; render(true); } },
  };
}

/* ── scroll driver ──────────────────────────────────────── */

function makeScroller(sectionId, onStep) {
  const steps = Array.from(document.querySelectorAll(`#${sectionId} .step`));
  let active = -1;
  const set = i => {
    if (i === active) return;
    active = i;
    steps.forEach((s, j) => s.classList.toggle('is-active', j === i));
    onStep(i);
  };
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) set(+e.target.dataset.step);
    }
  }, { rootMargin: '-40% 0px -55% 0px', threshold: 0 });
  steps.forEach(s => io.observe(s));
  set(0);
}

/* ── data tables (the no-hover, screen-reader-clean twin) ── */

function buildTables() {
  const host = document.getElementById('data-tables');
  const REF = d3.mean(ICE.filter(d => d.year <= 1992), d => d.extent);
  const specs = [
    {
      label: 'Global temperature anomaly, 1880–2024 (°C vs 1951–1980)',
      cols: ['Year', 'Anomaly (°C)'],
      rows: TEMP.map(d => [String(d.year), fmtSign2(d.anom)]),
    },
    {
      label: 'Atmospheric CO₂ at Mauna Loa, 1959–2024 (ppm)',
      cols: ['Year', 'CO₂ (ppm)'],
      rows: CO2.map(d => [String(d.year), fmt2(d.ppm)]),
    },
    {
      label: 'Arctic September sea-ice extent, 1979–2024 (millions of km²)',
      cols: ['Year', 'Extent', 'vs 1979–1992 avg'],
      rows: ICE.map(d => [String(d.year), fmt2(d.extent), fmtSign2(d.extent - REF)]),
    },
  ];
  for (const spec of specs) {
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = spec.label;
    det.appendChild(sum);
    const table = document.createElement('table');
    table.className = 'data-table';
    const thead = table.createTHead();
    const hr = thead.insertRow();
    for (const c of spec.cols) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = c;
      hr.appendChild(th);
    }
    const tbody = table.createTBody();
    for (const r of spec.rows) {
      const tr = tbody.insertRow();
      for (const v of r) tr.insertCell().textContent = v;
    }
    det.appendChild(table);
    host.appendChild(det);
  }
}

/* ── top nav: visibility, active section, reading progress ─ */

function initNav() {
  const nav = document.getElementById('topnav');
  const links = Array.from(nav.querySelectorAll('a[data-sec]'));
  const progress = nav.querySelector('.nav-progress');

  new IntersectionObserver(([e]) => {
    nav.classList.toggle('is-visible', !e.isIntersecting);
  }, { rootMargin: '-60px 0px 0px 0px' }).observe(document.querySelector('.masthead'));

  const secObs = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      links.forEach(a => a.classList.toggle('is-active', a.dataset.sec === e.target.id));
    }
  }, { rootMargin: '-30% 0px -55% 0px', threshold: 0 });
  links.forEach(a => secObs.observe(document.getElementById(a.dataset.sec)));

  links.forEach(a => a.addEventListener('click', ev => {
    ev.preventDefault();
    document.getElementById(a.dataset.sec)
      .scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
  }));

  return () => {
    const doc = document.documentElement;
    const p = doc.scrollTop / Math.max(1, doc.scrollHeight - window.innerHeight);
    progress.style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`;
  };
}

/* ── parallax + slow zoom on full-bleed media ──────────────
   Inside its clipped frame each image drifts (parallax) and gently
   scales up as the band travels through the viewport. */

function initParallax() {
  if (REDUCED) return () => {};
  const media = Array.from(document.querySelectorAll('.fullbleed')).map(fb => ({
    fb, img: fb.querySelector('.fullbleed-media img'),
  })).filter(m => m.img);
  return () => {
    const vh = window.innerHeight;
    for (const { fb, img } of media) {
      const r = fb.getBoundingClientRect();
      if (r.bottom < -40 || r.top > vh + 40) continue;
      const t = (r.top + r.height / 2 - vh / 2) / (vh + r.height); // −0.5 … 0.5
      const p = Math.max(0, Math.min(1, (vh - r.top) / (vh + r.height))); // 0 → 1
      const scale = 1.02 + p * 0.16; // clear push-in, always inside the frame
      img.style.transform =
        `translate3d(0, ${(-t * 14).toFixed(3)}%, 0) scale(${scale.toFixed(4)})`;
    }
  };
}

/* ── one-shot reveals: pull quotes & part headers rise in ── */

function initReveals() {
  if (REDUCED) return;
  const els = document.querySelectorAll('h2.part, .pullquote p');
  els.forEach(el => el.classList.add('reveal'));
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in-view');
      io.unobserve(e.target);
    }
  }, { threshold: 0.35, rootMargin: '0px 0px -8% 0px' });
  els.forEach(el => io.observe(el));
}

/* ── photo fallback: a band with no image reverts to paper ─ */

function initPhotoFallback() {
  document.querySelectorAll('.fullbleed').forEach(fb => {
    const img = fb.querySelector('.fullbleed-media img');
    if (!img) return;
    const fail = () => fb.classList.add('no-photo');
    if (img.complete && img.naturalWidth === 0) fail();
    img.addEventListener('error', fail);
  });
}

/* ── boot ───────────────────────────────────────────────── */

document.body.classList.add('is-loading');
initPhotoFallback();

const charts = {
  temp: tempChart(),
  co2: co2Chart(),
  ice: iceChart(),
};
makeScroller('scrolly-temp', i => charts.temp.setStep(i));
makeScroller('scrolly-co2', i => charts.co2.setStep(i));
makeScroller('scrolly-ice', i => charts.ice.setStep(i));
buildTables();

const updateProgress = initNav();
const updateParallax = initParallax();
initReveals();
let scrollTicking = false;
function onScroll() {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    updateProgress();
    updateParallax();
    scrollTicking = false;
  });
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    charts.temp.layout();
    charts.co2.layout();
    charts.ice.layout();
    onScroll();
  }, 150);
});

// masthead entrance: one staged reveal on load, then never again
requestAnimationFrame(() => {
  requestAnimationFrame(() => document.body.classList.remove('is-loading'));
});

})();
