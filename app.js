/* Pathology MCQ Bank — app logic. Plain JS, no framework. */
'use strict';

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const LETTERS = 'ABCDE';
const KEY = 'alameed_pathology_mcq_v4';
const DAY = 864e5;
const INTERVALS = [0, 1, 3, 7, 14, 30]; // spaced-repetition boxes, in days
const BY_ID = new Map(QUESTIONS.map(q => [q.id, q]));
const ALL_IDS = QUESTIONS.map(q => q.id);
const app = $('#app');

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function fmtTime(s) { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return (m < 10 ? '0' : '') + m + ':' + String(s % 60).padStart(2, '0'); }
function dayKey(t = Date.now()) { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
function haptic(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
function accClass(a) { return a == null ? '' : a >= 75 ? 'hi' : a >= 50 ? 'mid' : 'lo'; }
function relDate(t) {
  const d = Math.floor((new Date(dayKey()) - new Date(dayKey(t))) / DAY);
  if (d <= 0) return 'Today'; if (d === 1) return 'Yesterday'; if (d < 7) return d + ' days ago';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* ================= units (lecture groups) ================= */
const PART_ORDER = ['Immunopathology', 'Genetic Disorders', 'Neoplasia'];
const PART_LABEL = { 'Immunopathology': 'Part I · Immunopathology', 'Genetic Disorders': 'Part II · Genetic Disorders', 'Neoplasia': 'Part III · Neoplasia' };
const PART_META = {
  'Immunopathology': { cls: 'p-imm', icon: 'antibody' },
  'Genetic Disorders': { cls: 'p-gen', icon: 'dna' },
  'Neoplasia': { cls: 'p-neo', icon: 'cell' }
};
const ECG = `<svg class="ecg" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 34h150l8-6 8 6h22l7 10 10-40 10 44 7-14h24l10-8 12 8h120l8-6 8 6h22l7 10 10-40 10 44 7-14h24l10-8 12 8h46"/></svg>`;
const unitKey = q => q.source === 'original' ? 'orig:' + q.part : 'lec:' + q.lecture;
const UNITS = (() => {
  const m = new Map();
  for (const q of QUESTIONS) {
    const k = unitKey(q);
    if (!m.has(k)) {
      let title, sub, num;
      if (q.source === 'original') { title = 'Original exam questions'; sub = 'Pathology MCQ.pdf'; num = 0; }
      else { const mm = q.lecture.match(/^Lec (\d+):\s*(.*)$/); title = mm ? mm[2] : q.lecture; sub = mm ? 'Lecture ' + mm[1] : 'Lecture'; num = mm ? +mm[1] : 99; }
      m.set(k, { key: k, part: q.part, title, sub, num, ids: [] });
    }
    m.get(k).ids.push(q.id);
  }
  return [...m.values()].sort((a, b) => PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part) || a.num - b.num);
})();
const UNIT = new Map(UNITS.map(u => [u.key, u]));
const unitLabel = u => u.num ? `Lec ${u.num} · ${u.title}` : `${u.title} · ${u.part}`;

/* ================= state ================= */
const S = { answers: {}, flags: {}, theme: 'system', srs: {}, history: [], days: {}, session: null };

function load() {
  try {
    let raw = localStorage.getItem(KEY), migrate = false;
    if (!raw) { raw = localStorage.getItem('alameed_pathology_mcq_v3') || localStorage.getItem('alameed_pathology_mcq_v2'); migrate = !!raw; }
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.answers && typeof p.answers === 'object') {
      for (const [k, v] of Object.entries(p.answers)) {
        const q = BY_ID.get(+k);
        if (!q || typeof v !== 'number' || v < 0 || v >= q.options.length) continue;
        if (migrate && q.source !== 'original') continue; // the lecture bank was rewritten after v3
        S.answers[k] = v;
      }
    }
    if (p.flags && typeof p.flags === 'object') S.flags = p.flags;
    if (['system', 'light', 'dark'].includes(p.theme)) S.theme = p.theme;
    else if (typeof p.dark === 'boolean') S.theme = p.dark ? 'dark' : 'light';
    if (p.srs && typeof p.srs === 'object') S.srs = p.srs;
    if (Array.isArray(p.history)) S.history = p.history;
    if (p.days && typeof p.days === 'object') S.days = p.days;
    if (p.session && Array.isArray(p.session.qids) && p.session.qids.every(id => BY_ID.has(id))) S.session = p.session;
  } catch (e) {}
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      answers: S.answers, flags: S.flags, theme: S.theme, dark: isDark(), source: 'all',
      srs: S.srs, history: S.history.slice(-60), days: S.days, session: S.session
    }));
  } catch (e) {}
}

/* ================= theme ================= */
const mq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => S.theme === 'dark' || (S.theme === 'system' && mq.matches);
function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark());
  const m = $('meta[name="theme-color"]'); if (m) m.content = isDark() ? '#1a1612' : '#fbf7f0';
}
mq.addEventListener && mq.addEventListener('change', () => { if (S.theme === 'system') applyTheme(); });

/* ================= stats & pools ================= */
const isRight = id => S.answers[id] === BY_ID.get(id).answerIndex;
function statsFor(ids) {
  let a = 0, c = 0, f = 0;
  for (const id of ids) {
    if (S.answers[id] !== undefined) { a++; if (isRight(id)) c++; }
    if (S.flags[id]) f++;
  }
  return { n: ids.length, a, c, w: a - c, f, acc: a ? Math.round(c / a * 100) : null };
}
const wrongIds = (ids = ALL_IDS) => ids.filter(id => S.answers[id] !== undefined && !isRight(id));
const newIds = (ids = ALL_IDS) => ids.filter(id => S.answers[id] === undefined);
const flagIds = (ids = ALL_IDS) => ids.filter(id => S.flags[id]);
function dueIds(ids = ALL_IDS) {
  const now = Date.now();
  return ids.filter(id => {
    const r = S.srs[id];
    if (r) return r.d <= now;
    return S.answers[id] !== undefined && !isRight(id); // answered wrong before spaced review existed
  });
}
function record(id, opt) {
  const q = BY_ID.get(id);
  S.answers[id] = opt;
  const r = S.srs[id] || { b: 0, d: 0 };
  if (opt === q.answerIndex) { r.b = Math.min(r.b + 1, INTERVALS.length - 1); r.d = Date.now() + INTERVALS[r.b] * DAY; }
  else { r.b = 0; r.d = Date.now() + 10 * 60e3; }
  S.srs[id] = r;
  const k = dayKey(); S.days[k] = (S.days[k] || 0) + 1;
}
function streak() {
  let n = 0, t = Date.now();
  if (!S.days[dayKey(t)]) t -= DAY; // today not studied yet: streak still alive from yesterday
  while (S.days[dayKey(t)]) { n++; t -= DAY; }
  return n;
}

/* ================= sessions ================= */
function startSession({ mode = 'practice', title, ids, shuffle: sh = true, timed = false }) {
  if (!ids.length) { toast('No questions match that.'); return; }
  const qids = sh ? shuffle(ids.slice()) : ids.slice();
  S.session = { mode, title, qids, idx: 0, picks: {}, seconds: 0, limit: timed ? qids.length * 60 : 0, done: false, t: Date.now() };
  save();
  closeSheet(true);
  location.hash = '#/quiz';
  if (location.hash === '#/quiz') render();
}
function quickIds(n = 10) {
  const due = shuffle(dueIds()), fresh = shuffle(newIds().filter(id => !due.includes(id)));
  const rest = shuffle(ALL_IDS.filter(id => !due.includes(id) && !fresh.includes(id)));
  return [...due, ...fresh, ...rest].slice(0, n);
}
function startUnit(key) {
  const u = UNIT.get(key);
  const pending = newIds(u.ids);
  if (pending.length) startSession({ title: unitLabel(u), ids: pending, shuffle: false });
  else startSession({ title: unitLabel(u) + ' · review', ids: u.ids, shuffle: true });
}
function sessionResult(s) {
  let c = 0, w = 0, skip = 0;
  for (const id of s.qids) { const p = s.picks[id]; if (p === undefined) skip++; else if (p === BY_ID.get(id).answerIndex) c++; else w++; }
  return { c, w, skip, n: s.qids.length };
}
function finishSession() {
  const s = S.session; if (!s) return;
  if (!s.done) {
    if (s.mode === 'exam') for (const [id, p] of Object.entries(s.picks)) record(+id, p);
    s.done = true; s.idx = 0;
    const r = sessionResult(s);
    if (r.c + r.w > 0) S.history.push({ t: Date.now(), mode: s.mode, title: s.title, c: r.c, n: s.mode === 'exam' ? r.n : r.c + r.w, sec: s.seconds });
    save();
  }
  stopTimer();
  location.hash = '#/results';
}

/* ================= UI bits ================= */
let toastTimer;
function toast(msg) {
  $$('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 2200);
}

function openSheet(html, onMount) {
  closeSheet(true);
  const sc = document.createElement('div');
  sc.className = 'scrim';
  sc.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div>${html}</div>`;
  sc.addEventListener('click', e => { if (e.target === sc) closeSheet(); });
  document.body.appendChild(sc);
  document.body.classList.add('noscroll');
  const sheet = sc.firstElementChild;
  // drag down to dismiss
  let y0 = null, dy = 0;
  sheet.addEventListener('touchstart', e => { if (sheet.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; } }, { passive: true });
  sheet.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0) sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (y0 == null) return; y0 = null;
    sheet.style.transition = 'transform .22s ease';
    if (dy > 110) closeSheet(); else sheet.style.transform = '';
  });
  if (onMount) onMount(sheet);
  const f = sheet.querySelector('[data-autofocus]'); if (f) f.focus({ preventScroll: true });
  return sheet;
}
function closeSheet(instant) {
  const sc = $('.scrim'); if (!sc) return;
  document.body.classList.remove('noscroll');
  if (instant) { sc.remove(); return; }
  sc.classList.add('closing');
  setTimeout(() => sc.remove(), 220);
}

function ring(pct, label, sub, color) {
  return `<div class="ring" style="--p:${pct};${color ? '--c:' + color : ''}">
    <svg viewBox="0 0 110 110"><circle class="track" cx="55" cy="55" r="46"/><circle class="bar" cx="55" cy="55" r="46"/></svg>
    <div class="label"><div><b class="num">${label}</b><small>${sub}</small></div></div></div>`;
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#d56f40', '#5e8c4b', '#e2697c', '#f0c060', '#6d4fc2'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 1.6 + Math.random() * 1.6 + 's';
    p.style.animationDelay = Math.random() * .4 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4000);
}

/* ================= views ================= */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late-night studying 🌙' : h < 12 ? 'Good morning ☀️' : h < 18 ? 'Good afternoon 🍵' : 'Good evening 🌿';
}

function homeTopbar() {
  return `<header class="topbar">
    <div class="brand grow"><div class="brand-mark">${ic('micro')}<span class="beat">${ic('pulse', 'sm')}</span></div>
      <div style="min-width:0"><h1>Pathology MCQ Bank</h1><p>University of Al-Ameed · 3rd year</p></div></div>
    <button class="icon-btn" data-act="theme" aria-label="Toggle dark mode">${ic(isDark() ? 'sun' : 'moon')}</button>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${ic('sliders')}</button>
  </header>`;
}

function viewHome() {
  const st = statsFor(ALL_IDS);
  const pct = Math.round(st.a / st.n * 100);
  const due = dueIds().length, wrong = st.w, flags = st.f;
  const s = S.session;
  const sk = streak();
  const msg = st.a === 0 ? 'Pick a lecture below, or tap Quick practice to start.'
    : st.a === st.n ? 'Every question answered — keep reviewing to lock it in.'
    : `${st.a} of ${st.n} answered${sk > 1 ? ` · 🔥 ${sk}-day streak` : ''}`;

  let cont = '';
  if (s && !s.done) {
    const answered = Object.keys(s.picks).length;
    cont = `<button class="continue" data-act="resume">
      <div class="grow"><b>Continue: ${esc(s.title)}</b>
      <small>${s.mode === 'exam' ? 'Exam · ' : ''}${answered} of ${s.qids.length} answered${s.limit ? ' · ' + fmtTime(s.limit - s.seconds) + ' left' : ''}</small>
      <div class="bar"><i style="width:${Math.round(answered / s.qids.length * 100)}%"></i></div></div>
      ${ic('play', 'lg')}</button>`;
  }

  const parts = PART_ORDER.map(part => {
    const units = UNITS.filter(u => u.part === part);
    const pm = PART_META[part];
    return `<div class="part-head ${pm.cls}"><span class="part-ic">${ic(pm.icon, 'sm')}</span>${PART_LABEL[part]}</div>
      <div class="lec-list">${units.map(u => {
        const x = statsFor(u.ids);
        const accTxt = x.acc == null ? '<span style="color:var(--muted)">—</span>' : x.acc + '%';
        const status = x.a === 0 ? 'Not started' : x.a === x.n ? 'Done' : `${x.a}/${x.n}`;
        return `<button class="card lec has-ic ${pm.cls}" data-act="unit" data-key="${esc(u.key)}">
          <span class="lec-ic">${u.num ? `<b class="num">${u.num}</b>` : ic('micro', 'sm')}</span>
          <div><div class="t">${esc(u.title)}</div><div class="s">${esc(u.sub)} · ${x.n} questions</div></div>
          <div class="acc ${accClass(x.acc)} num">${accTxt}<small>${status}</small></div>
          <div class="meter"><i class="g" style="width:${x.c / x.n * 100}%"></i><i class="b" style="width:${x.w / x.n * 100}%"></i></div>
        </button>`;
      }).join('')}</div>`;
  }).join('');

  const recent = S.history.slice(-3).reverse();
  const recentHtml = recent.length ? `<div class="section-title"><span>Recent sessions</span><a href="#/progress">See all</a></div>
    <div class="history">${recent.map(histRow).join('')}</div>` : '';

  app.innerHTML = `<div class="view">${homeTopbar()}
    <section class="card hero">${ECG}
      ${ring(pct, pct + '%', 'done')}
      <div><h2>${greeting()}</h2><p>${msg}</p>
        <div class="stats-row">
          <div class="stat"><b class="num">${st.acc == null ? '—' : st.acc + '%'}</b><span>Accuracy</span></div>
          <div class="stat good"><b class="num">${st.c}</b><span>Correct</span></div>
          <div class="stat bad"><b class="num">${st.w}</b><span>Wrong</span></div>
          <div class="stat flag"><b class="num">${st.f}</b><span>Flagged</span></div>
        </div></div>
    </section>
    ${cont}
    <div class="actions">
      <button class="card action t-accent" data-act="quick"><span class="ic">${ic('zap')}</span><span><b>Quick 10</b><small>${due ? plural(due, 'question') + ' due' : 'Smart mix for you'}</small></span></button>
      <button class="card action t-exam" data-act="setup" data-mode="exam"><span class="ic">${ic('exam')}</span><span><b>Mock exam</b><small>Timed, no hints</small></span></button>
      <button class="card action t-bad" data-act="mistakes" ${wrong ? '' : 'disabled'}><span class="ic">${ic('redo')}</span><span><b>Fix mistakes</b><small>${wrong ? plural(wrong, 'question') : 'None yet'}</small></span></button>
      <button class="card action t-flag" data-act="flagged" ${flags ? '' : 'disabled'}><span class="ic">${ic('flag')}</span><span><b>Flagged</b><small>${flags ? plural(flags, 'question') : 'Flag tricky ones'}</small></span></button>
    </div>
    <div class="section-title"><span>Lectures</span><button data-act="setup">Custom session</button></div>
    ${parts}
    ${recentHtml}
    <p class="footer-note">266 MCQs · explanations in Arabic · works offline once loaded<br><a href="classic.html">Classic version</a></p>
  </div>`;
}

function histRow(h) {
  const pct = Math.round(h.c / h.n * 100);
  return `<div class="card hist"><span class="pill ${h.mode === 'exam' ? 'exam' : 'accent'}">${h.mode === 'exam' ? 'Exam' : 'Practice'}</span>
    <div class="grow"><div>${esc(h.title)}</div><small>${relDate(h.t)} · ${h.c}/${h.n}${h.sec ? ' · ' + fmtTime(h.sec) : ''}</small></div>
    <span class="score num acc ${accClass(pct)}">${pct}%</span></div>`;
}

/* ---------- setup sheet ---------- */
const setup = { mode: 'practice', units: new Set(UNITS.map(u => u.key)), filter: 'all', count: 20, shuffle: true, timed: true };
function setupPool() {
  let ids = UNITS.filter(u => setup.units.has(u.key)).flatMap(u => u.ids);
  if (setup.filter === 'new') ids = newIds(ids);
  else if (setup.filter === 'wrong') ids = wrongIds(ids);
  else if (setup.filter === 'flag') ids = flagIds(ids);
  return ids;
}
function openSetup(opts = {}) {
  Object.assign(setup, opts);
  if (opts.mode === 'exam') { setup.count = 40; setup.filter = 'all'; }
  const sheet = openSheet(`<h3>New session</h3><p class="sub">Choose what to study. Your progress saves automatically.</p>
    <div id="setup-body"></div>
    <div class="sheet-foot"><button class="btn primary block" id="setup-go"></button><div class="hint" id="setup-hint"></div></div>`);
  const draw = () => {
    const pool = setupPool();
    const n = setup.count ? Math.min(setup.count, pool.length) : pool.length;
    const seg = (name, val, label) => `<button data-set="${name}" data-val="${val}" aria-pressed="${String(setup[name]) === String(val)}">${label}</button>`;
    $('#setup-body', sheet).innerHTML = `
      <div class="field"><div class="lbl">Mode</div><div class="seg">${seg('mode', 'practice', 'Practice')}${seg('mode', 'exam', 'Exam')}</div></div>
      <div class="field"><div class="lbl">Topics</div>
        ${PART_ORDER.map(part => {
          const us = UNITS.filter(u => u.part === part);
          const allOn = us.every(u => setup.units.has(u.key));
          return `<div style="margin:10px 0 6px;display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span style="font-size:13px;font-weight:800;color:var(--ink-2)">${PART_LABEL[part]}</span>
              <button class="chip" style="padding:4px 10px;font-size:12px" data-part="${esc(part)}">${allOn ? 'Clear' : 'All'}</button></div>
            <div class="chipwrap">${us.map(u => `<button class="chip ${setup.units.has(u.key) ? 'on' : ''}" data-unit="${esc(u.key)}" aria-pressed="${setup.units.has(u.key)}">${u.num ? 'Lec ' + u.num : 'Original'}</button>`).join('')}</div>`;
        }).join('')}
      </div>
      <div class="field"><div class="lbl">Questions</div><div class="seg">${seg('filter', 'all', 'All')}${seg('filter', 'new', 'Unseen')}${seg('filter', 'wrong', 'Wrong')}${seg('filter', 'flag', 'Flagged')}</div></div>
      <div class="field"><div class="lbl">How many</div><div class="seg">${seg('count', 10, '10')}${seg('count', 20, '20')}${seg('count', 40, '40')}${seg('count', 0, 'All')}</div></div>
      <div class="field">
        <div class="toggle-row">Shuffle questions<button class="switch" role="switch" data-toggle="shuffle" aria-checked="${setup.shuffle}" aria-label="Shuffle"></button></div>
        ${setup.mode === 'exam' ? `<div class="toggle-row">Time limit (1 min / question)<button class="switch" role="switch" data-toggle="timed" aria-checked="${setup.timed}" aria-label="Time limit"></button></div>` : ''}
      </div>`;
    const go = $('#setup-go', sheet);
    go.className = 'btn block ' + (setup.mode === 'exam' ? 'exam' : 'primary');
    go.disabled = n === 0;
    go.innerHTML = n ? `${ic('play', 'sm')} Start ${setup.mode === 'exam' ? 'exam' : 'practice'} · ${n} Qs` : 'No questions match';
    $('#setup-hint', sheet).textContent = setup.mode === 'exam'
      ? `Answers stay hidden until you submit${setup.timed ? ` · ${n} min` : ''}.`
      : 'You see the answer and explanation right after each pick.';
  };
  draw();
  sheet.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) { const v = b.dataset.val; setup[b.dataset.set] = b.dataset.set === 'count' ? +v : v; }
    else if (b.dataset.unit) { const k = b.dataset.unit; setup.units.has(k) ? setup.units.delete(k) : setup.units.add(k); }
    else if (b.dataset.part) {
      const us = UNITS.filter(u => u.part === b.dataset.part);
      const allOn = us.every(u => setup.units.has(u.key));
      us.forEach(u => allOn ? setup.units.delete(u.key) : setup.units.add(u.key));
    }
    else if (b.dataset.toggle) setup[b.dataset.toggle] = !setup[b.dataset.toggle];
    else if (b.id === 'setup-go') {
      let ids = setupPool();
      if (setup.shuffle) shuffle(ids);
      if (setup.count) ids = ids.slice(0, setup.count);
      const chosen = UNITS.filter(u => setup.units.has(u.key));
      const title = chosen.length === UNITS.length ? 'All lectures' : chosen.length === 1 ? unitLabel(chosen[0]) : plural(chosen.length, 'topic');
      startSession({ mode: setup.mode, title: (setup.mode === 'exam' ? 'Mock exam · ' : '') + title, ids, shuffle: false, timed: setup.mode === 'exam' && setup.timed });
      return;
    } else return;
    draw();
  });
}

/* ---------- quiz ---------- */
let timerId = null;
function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
function startTimer() {
  stopTimer();
  const s = S.session; if (!s || s.done) return;
  const tick = () => {
    const el = $('#timer span');
    if (el) {
      el.textContent = s.limit ? fmtTime(s.limit - s.seconds) : fmtTime(s.seconds);
      if (s.limit && s.limit - s.seconds <= 60) $('#timer').style.color = 'var(--bad)';
    }
  };
  tick();
  timerId = setInterval(() => {
    if (document.hidden) return;
    s.seconds++;
    tick();
    if (s.seconds % 5 === 0) save();
    if (s.limit && s.seconds >= s.limit) { toast('Time’s up — exam submitted'); finishSession(); }
  }, 1000);
}

const curQ = () => BY_ID.get(S.session.qids[S.session.idx]);

function viewQuiz() {
  const s = S.session;
  if (!s) { location.replace('#/'); return; }
  const exam = s.mode === 'exam';
  app.innerHTML = `<div class="view ${exam && !s.done ? 'exam-mode' : ''}">
    <header class="topbar qtop">
      <div class="qtop-row">
        <button class="icon-btn" data-act="quit" aria-label="Close and save">${ic('x')}</button>
        <div class="grow"><div class="count num" id="qcount"></div>
          <div style="font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.done ? 'Review · ' : ''}${esc(s.title)}</div></div>
        ${exam && !s.done ? `<span class="timer num" id="timer">${ic('clock', 'sm')}<span></span></span>` : ''}
        <button class="icon-btn" id="flagbtn" data-act="flag" aria-label="Flag question" aria-pressed="false">${ic('flag')}</button>
        <button class="icon-btn" data-act="grid" aria-label="Question overview">${ic('grid')}</button>
      </div>
      <div class="progress ${exam ? 'exam' : ''}"><i id="qprog"></i></div>
    </header>
    <div id="qslot"></div>
    <p class="kbd-hint"><kbd>A</kbd>–<kbd>E</kbd> answer · <kbd>←</kbd> <kbd>→</kbd> move · <kbd>F</kbd> flag · <kbd>Enter</kbd> next</p>
  </div>
  <nav class="qnav"><div class="qnav-in" id="qnav"></div></nav>`;
  renderQ();
  bindSwipe($('#qslot'));
  if (exam && !s.done) startTimer();
  else if (!s.done) { // practice: count time silently
    stopTimer();
    timerId = setInterval(() => { if (!document.hidden) { s.seconds++; if (s.seconds % 10 === 0) save(); } }, 1000);
  }
}

function revealFor(s, id) { return s.done || (s.mode === 'practice' && s.picks[id] !== undefined); }

function cardHtml(fresh) {
  const s = S.session, q = curQ(), pick = s.picks[q.id];
  const reveal = revealFor(s, q.id);
  const u = UNIT.get(unitKey(q));
  const opts = q.options.map((o, i) => {
    let cls = '', tag = '';
    if (reveal) {
      if (i === q.answerIndex) { cls = 'right' + (fresh && pick === i ? ' pop' : ''); tag = `<span class="tag">${ic('check', 'sm')}</span>`; }
      else if (i === pick) { cls = 'wrong' + (fresh ? ' shake' : ''); tag = `<span class="tag">Your pick</span>`; }
      else cls = 'dim';
    } else if (i === pick) cls = 'sel';
    return `<button class="opt ${cls}" data-opt="${i}" ${reveal ? 'disabled' : ''} aria-label="Option ${LETTERS[i]}: ${esc(o)}">
      <span class="key">${LETTERS[i]}</span><span class="txt">${esc(o)}</span>${tag}</button>`;
  }).join('');
  let explain = '';
  if (reveal) {
    const ok = pick === q.answerIndex;
    const verdict = pick === undefined ? `<div class="verdict no">Skipped — answer is ${LETTERS[q.answerIndex]}</div>`
      : ok ? `<div class="verdict ok">${ic('check')} Correct!</div>`
      : `<div class="verdict no">${ic('x')} Not quite — answer is ${LETTERS[q.answerIndex]}. ${esc(q.options[q.answerIndex])}</div>`;
    explain = `<div class="explain ${fresh ? 'fresh' : ''}" id="explain">${verdict}
      <div class="ar" lang="ar"><b>لماذا؟ </b>${esc(q.why)}</div>
      ${q.explanation && q.explanation !== q.why ? `<div class="en">${esc(q.explanation)}</div>` : ''}
      <div class="src">Source: ${esc(q.lecture)} · ${esc(q.origRef)}</div></div>`;
  }
  return `<article class="card qcard ${PART_META[q.part].cls}" aria-label="Question ${s.idx + 1}">
    <div class="qmeta"><span class="pill accent">${u.num ? 'Lec ' + u.num : 'Original'}</span><span class="pill part ${PART_META[q.part].cls}">${ic(PART_META[q.part].icon, 'sm')}${esc(q.part)}</span></div>
    <h2 class="stem">${esc(q.stem)}</h2>
    <div class="opts" role="group" aria-label="Answer options">${opts}</div>${explain}</article>`;
}

function renderQ(dir = 0, fresh = false) {
  const s = S.session, q = curQ();
  const slot = $('#qslot'); if (!slot) return;
  slot.innerHTML = cardHtml(fresh);
  const card = slot.firstElementChild;
  if (dir) card.classList.add(dir > 0 ? 'swipe-in-l' : 'swipe-in-r');
  const answered = Object.keys(s.picks).length;
  $('#qcount').innerHTML = `${s.mode === 'exam' && !s.done ? '' : 'Question '}${s.idx + 1} <small>/ ${s.qids.length}</small>`;
  $('#qprog').style.width = (s.done ? (s.idx + 1) / s.qids.length : answered / s.qids.length) * 100 + '%';
  const fb = $('#flagbtn'); fb.setAttribute('aria-pressed', String(!!S.flags[q.id]));
  const last = s.idx === s.qids.length - 1;
  const picked = s.picks[q.id] !== undefined;
  let main;
  if (s.done) main = last ? `<button class="btn primary" data-act="results">See results</button>` : `<button class="btn primary" data-act="next">Next ${ic('right', 'sm')}</button>`;
  else if (s.mode === 'exam') main = last ? `<button class="btn exam" data-act="finish">Submit exam</button>` : `<button class="btn exam" data-act="next">Next ${ic('right', 'sm')}</button>`;
  else main = last ? `<button class="btn ${picked ? 'primary' : ''}" data-act="finish">${picked ? 'Finish' : 'Skip & finish'}</button>`
    : `<button class="btn ${picked ? 'primary' : ''}" data-act="next">${picked ? 'Next' : 'Skip'} ${ic('right', 'sm')}</button>`;
  $('#qnav').innerHTML = `<button class="btn" data-act="prev" aria-label="Previous question" ${s.idx === 0 ? 'disabled' : ''} style="padding:0 14px">${ic('left')}</button>${main}`;
  if (fresh) {
    const ex = $('#explain');
    if (ex) requestAnimationFrame(() => {
      const r = ex.getBoundingClientRect();
      const navH = $('.qnav').offsetHeight;
      if (r.bottom > innerHeight - navH) window.scrollBy({ top: Math.min(r.top - 80, r.bottom - (innerHeight - navH) + 16), behavior: 'smooth' });
    });
  }
}

let animating = false;
function move(d) {
  const s = S.session; if (!s || animating) return;
  const ni = s.idx + d;
  if (ni < 0) return;
  if (ni >= s.qids.length) { if (s.done) location.hash = '#/results'; else d > 0 && confirmFinish(); return; }
  const card = $('#qslot .qcard');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = () => { s.idx = ni; save(); renderQ(d); animating = false; window.scrollTo(0, 0); };
  if (card && !reduce) { animating = true; card.classList.add(d > 0 ? 'swipe-out-l' : 'swipe-out-r'); setTimeout(go, 150); }
  else go();
}
function jump(i) { const s = S.session; const d = i > s.idx ? 1 : i < s.idx ? -1 : 0; s.idx = i; save(); renderQ(d); scrollTo(0, 0); }

function pick(i) {
  const s = S.session, q = curQ();
  if (!s || s.done || i >= q.options.length) return;
  if (s.mode === 'practice') {
    if (s.picks[q.id] !== undefined) return;
    s.picks[q.id] = i;
    record(q.id, i);
    save();
    haptic(i === q.answerIndex ? 12 : [25, 50, 25]);
    renderQ(0, true);
  } else {
    s.picks[q.id] = i;
    save();
    haptic(8);
    renderQ();
  }
}

function confirmFinish() {
  const s = S.session; if (!s || s.done) return;
  const answered = Object.keys(s.picks).length, left = s.qids.length - answered;
  if (s.mode === 'practice' && left === 0) { finishSession(); return; }
  openSheet(`<h3>${s.mode === 'exam' ? 'Submit exam?' : 'Finish session?'}</h3>
    <p class="sub">${left ? `You have <b>${plural(left, 'unanswered question')}</b>. ${s.mode === 'exam' ? 'They’ll count as wrong.' : 'They’ll be marked as skipped.'}` : 'You’ve answered every question.'}</p>
    <div class="sheet-foot">
      <button class="btn ${s.mode === 'exam' ? 'exam' : 'primary'} block" data-act="finish-now" data-autofocus>${s.mode === 'exam' ? 'Submit now' : 'Finish'}</button>
      <button class="btn ghost block" data-act="close-sheet">Keep going</button></div>`);
}

function openGrid() {
  const s = S.session;
  const cells = s.qids.map((id, i) => {
    const p = s.picks[id]; let c = '';
    if (p !== undefined) c = revealFor(s, id) ? (p === BY_ID.get(id).answerIndex ? 'g' : 'b') : 'done';
    if (S.flags[id]) c += ' f';
    if (i === s.idx) c += ' cur';
    return `<button class="${c}" data-jump="${i}" aria-label="Question ${i + 1}">${i + 1}</button>`;
  }).join('');
  const exam = s.mode === 'exam' && !s.done;
  const legend = exam
    ? `<span><i style="background:var(--accent-soft);border:1.5px solid var(--accent)"></i>Answered</span>`
    : `<span><i style="background:var(--good)"></i>Correct</span><span><i style="background:var(--bad)"></i>Wrong</span>`;
  openSheet(`<h3>Overview</h3><p class="sub">${Object.keys(s.picks).length} of ${s.qids.length} answered</p>
    <div class="legend">${legend}<span><i style="background:var(--bg-2);border:1.5px solid var(--line)"></i>Not yet</span><span><i style="background:var(--flag);border-radius:50%"></i>Flagged</span></div>
    <div class="grid-nav">${cells}</div>
    ${s.done ? '' : `<div class="sheet-foot"><button class="btn ${exam ? 'exam' : ''} block" data-act="finish">${exam ? 'Submit exam' : 'Finish session'}</button></div>`}`);
}

function bindSwipe(el) {
  let x0 = null, y0 = 0, t0 = 0;
  el.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - t0 < 600) move(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ---------- results ---------- */
function viewResults() {
  const s = S.session;
  if (!s || !s.done) { location.replace(s ? '#/quiz' : '#/'); return; }
  const r = sessionResult(s);
  const base = s.mode === 'exam' ? r.n : Math.max(1, r.c + r.w);
  const pct = Math.round(r.c / base * 100);
  const head = pct >= 85 ? 'Outstanding! 🎉' : pct >= 70 ? 'Great work 🌟' : pct >= 50 ? 'Solid effort 🌱' : 'Keep going — it sticks with practice 💪';
  const byUnit = new Map();
  for (const id of s.qids) {
    const k = unitKey(BY_ID.get(id));
    const e = byUnit.get(k) || { c: 0, n: 0 };
    e.n++; if (s.picks[id] === BY_ID.get(id).answerIndex) e.c++;
    byUnit.set(k, e);
  }
  const rows = [...byUnit.entries()].sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).map(([k, e]) => {
    const p = Math.round(e.c / e.n * 100), u = UNIT.get(k);
    const col = p >= 75 ? 'var(--good)' : p >= 50 ? 'var(--flag)' : 'var(--bad)';
    return `<div class="brow"><div class="h"><span>${esc(unitLabel(u))}</span><span class="num">${e.c}/${e.n}</span></div>
      <div class="meter"><i style="width:${p}%;background:${col}"></i></div></div>`;
  }).join('');
  const redo = s.qids.filter(id => s.picks[id] !== BY_ID.get(id).answerIndex);
  app.innerHTML = `<div class="view">
    <header class="topbar"><button class="icon-btn" data-act="home" aria-label="Home">${ic('x')}</button>
      <div class="grow" style="font-weight:800">Results</div></header>
    <section class="card result-hero">
      ${ring(pct, pct + '%', 'score', pct >= 70 ? 'var(--good)' : pct >= 50 ? 'var(--flag)' : 'var(--bad)')}
      <h2>${head}</h2><p>${esc(s.title)}</p>
      <div class="result-stats">
        <div class="stat good"><b class="num">${r.c}</b><span>Correct</span></div>
        <div class="stat bad"><b class="num">${r.w}</b><span>Wrong</span></div>
        <div class="stat"><b class="num">${r.skip}</b><span>Skipped</span></div>
        <div class="stat"><b class="num">${fmtTime(s.seconds)}</b><span>Time</span></div>
      </div>
    </section>
    <div class="result-actions">
      ${redo.length ? `<button class="btn primary block" data-act="redo">${ic('redo', 'sm')} Redo ${redo.length} missed${r.skip ? ' or skipped' : ''}</button>` : ''}
      <button class="btn block" data-act="review">${ic('book', 'sm')} Review all answers</button>
    </div>
    <div class="section-title"><span>By lecture</span></div>
    <div class="card breakdown">${rows}</div>
    <div class="result-actions"><button class="btn ghost block" data-act="home">Back to home</button></div>
  </div>`;
  if (pct >= 80 && !s.celebrated) { s.celebrated = true; save(); setTimeout(confetti, 250); }
}

/* ---------- browse ---------- */
const B = { q: '', part: 'all', status: 'all', limit: 25 };
function browseMatches() {
  const term = B.q.trim().toLowerCase();
  return QUESTIONS.filter(q => {
    if (B.part !== 'all' && q.part !== B.part) return false;
    if (B.status === 'wrong' && !(S.answers[q.id] !== undefined && !isRight(q.id))) return false;
    if (B.status === 'new' && S.answers[q.id] !== undefined) return false;
    if (B.status === 'flag' && !S.flags[q.id]) return false;
    if (term) {
      const hay = (q.stem + ' ' + q.options.join(' ') + ' ' + q.explanation + ' ' + q.why + ' ' + q.lecture).toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });
}
function hl(text) {
  const t = esc(text), term = B.q.trim();
  if (!term) return t;
  const re = new RegExp(esc(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  return t.replace(re, m => `<mark>${m}</mark>`);
}
function viewBrowse() {
  const chip = (k, v, label) => `<button class="chip" data-b="${k}" data-v="${esc(v)}" aria-pressed="${B[k] === v}">${label}</button>`;
  app.innerHTML = `<div class="view">
    <header class="topbar"><div class="grow"><h1 class="serif" style="margin:0;font-size:24px">Browse</h1></div></header>
    <label class="search">${ic('search')}<input id="bq" type="search" placeholder="Search p53, amyloid, Down syndrome…" value="${esc(B.q)}" autocomplete="off" enterkeyhint="search" aria-label="Search questions"></label>
    <div class="chips">${chip('part', 'all', 'All parts')}${PART_ORDER.map(p => chip('part', p, p)).join('')}</div>
    <div class="chips" style="padding-top:4px">${chip('status', 'all', 'Any status')}${chip('status', 'new', 'Unseen')}${chip('status', 'wrong', 'Got wrong')}${chip('status', 'flag', 'Flagged')}</div>
    <div id="blist"></div></div>`;
  drawBrowse();
  let t;
  $('#bq').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { B.q = e.target.value; B.limit = 25; drawBrowse(); }, 120); });
}
function drawBrowse() {
  const list = browseMatches();
  const shown = list.slice(0, B.limit);
  const el = $('#blist'); if (!el) return;
  if (!list.length) { el.innerHTML = `<div class="empty"><div class="big">🍃</div><p>Nothing matches. Try another word.</p></div>`; return; }
  el.innerHTML = `<div class="result-count num">${plural(list.length, 'question')}${list.length ? ` · <button data-act="practice-list" style="color:var(--accent);font-weight:800">Practice these</button>` : ''}</div>
    ${shown.map(q => {
      const a = S.answers[q.id];
      const dot = a === undefined ? '' : isRight(q.id) ? 'g' : 'b';
      const u = UNIT.get(unitKey(q));
      return `<details class="card bq"><summary><div class="bq-stem">${hl(q.stem)}</div>
        <div class="bq-meta"><span class="status-dot ${dot}"></span>${u.num ? 'Lec ' + u.num : 'Original'} · ${esc(q.part)}${S.flags[q.id] ? ' · ⚑ flagged' : ''}</div></summary>
        <div class="bq-body"><ol>${q.options.map((o, i) => `<li class="${i === q.answerIndex ? 'ans' : ''}"><b>${LETTERS[i]}.</b> ${hl(o)}</li>`).join('')}</ol>
        <div class="explain" style="margin-top:12px"><div class="ar" lang="ar"><b>لماذا؟ </b>${hl(q.why)}</div>
        ${q.explanation && q.explanation !== q.why ? `<div class="en">${hl(q.explanation)}</div>` : ''}<div class="src">${esc(q.lecture)} · ${esc(q.origRef)}</div></div></div></details>`;
    }).join('')}
    ${list.length > shown.length ? `<button class="btn block" data-act="more">Show more (${list.length - shown.length} left)</button>` : ''}`;
}

/* ---------- progress ---------- */
function viewProgress() {
  const st = statsFor(ALL_IDS);
  const pct = Math.round(st.a / st.n * 100);
  const days = [];
  for (let i = 13; i >= 0; i--) { const t = Date.now() - i * DAY; days.push({ k: dayKey(t), n: S.days[dayKey(t)] || 0, d: new Date(t) }); }
  const max = Math.max(10, ...days.map(d => d.n));
  const week = days.slice(7).reduce((a, d) => a + d.n, 0);
  const units = UNITS.map(u => ({ u, x: statsFor(u.ids) }));
  const weak = units.filter(e => e.x.a >= 3).sort((a, b) => a.x.acc - b.x.acc);
  const partRows = PART_ORDER.map(p => {
    const x = statsFor(QUESTIONS.filter(q => q.part === p).map(q => q.id));
    return `<div class="brow"><div class="h"><span>${PART_LABEL[p]}</span><span class="num">${x.a}/${x.n}${x.acc != null ? ' · ' + x.acc + '%' : ''}</span></div>
      <div class="meter" style="display:flex"><i style="width:${x.c / x.n * 100}%;background:var(--good);border-radius:0"></i><i style="width:${x.w / x.n * 100}%;background:var(--bad);opacity:.75;border-radius:0"></i></div></div>`;
  }).join('');
  app.innerHTML = `<div class="view">
    <header class="topbar"><div class="grow"><h1 class="serif" style="margin:0;font-size:24px">Progress</h1></div></header>
    <section class="card hero">
      ${ring(pct, pct + '%', 'covered')}
      <div><h2>${st.a} / ${st.n} answered</h2><p>${st.acc == null ? 'No answers yet.' : `Accuracy ${st.acc}% · ${dueIds().length} due for review`}</p>
        <div class="stats-row"><div class="stat"><b class="num">🔥 ${streak()}</b><span>Day streak</span></div>
        <div class="stat"><b class="num">${week}</b><span>This week</span></div></div></div>
    </section>
    <div class="section-title"><span>Last 14 days</span></div>
    <div class="card" style="padding:16px 14px 10px">
      <div style="display:flex;align-items:flex-end;gap:5px;height:96px">${days.map(d => `<div title="${d.k}: ${d.n}" style="flex:1;height:${Math.max(4, d.n / max * 100)}%;border-radius:5px;background:${d.n ? 'var(--accent)' : 'var(--bg-2)'};opacity:${d.k === dayKey() ? 1 : .8}"></div>`).join('')}</div>
      <div style="display:flex;gap:5px;margin-top:6px">${days.map(d => `<div style="flex:1;text-align:center;font-size:10.5px;color:var(--muted);font-weight:700">${d.d.toLocaleDateString(undefined, { weekday: 'narrow' })}</div>`).join('')}</div>
    </div>
    <div class="section-title"><span>By part</span></div>
    <div class="card breakdown">${partRows}</div>
    ${weak.length ? `<div class="section-title"><span>Weakest first</span></div>
      <div class="lec-list">${weak.slice(0, 5).map(({ u, x }) => `<button class="card lec" data-act="unit-wrong" data-key="${esc(u.key)}">
        <div><div class="t">${esc(unitLabel(u))}</div><div class="s">${x.w} wrong · tap to drill</div></div>
        <div class="acc ${accClass(x.acc)} num">${x.acc}%<small>${x.a}/${x.n}</small></div></button>`).join('')}</div>` : ''}
    <div class="section-title"><span>History</span></div>
    ${S.history.length ? `<div class="history">${S.history.slice(-15).reverse().map(histRow).join('')}</div>`
      : `<div class="card empty"><p>Finished sessions and exams show up here.</p></div>`}
  </div>`;
}

/* ---------- notes ---------- */
function viewNotes() {
  const rows = [
    ['Differentiation & anaplasia', 'Well-differentiated; closely resembles tissue of origin; no anaplasia.', 'Well- to undifferentiated (anaplastic): pleomorphism, hyperchromatic nuclei, high N:C ratio (~1:1), loss of polarity.'],
    ['Rate of growth', 'Usually slow and progressive; mitoses rare and normal.', 'Usually rapid and erratic; mitoses numerous and often atypical.'],
    ['Local invasion', 'Cohesive, expansile, usually encapsulated; does not infiltrate.', 'Infiltrates and destroys surrounding tissue; poorly demarcated, non-encapsulated.'],
    ['Metastasis', 'Absent.', 'Frequent (lymphatic, blood, body cavities) — the most reliable sign of malignancy.']
  ];
  app.innerHTML = `<div class="view">
    <header class="topbar"><div class="grow"><h1 class="serif" style="margin:0;font-size:24px">Notes</h1></div></header>
    <div class="section-title" style="margin-top:6px"><span>Benign vs malignant tumors</span></div>
    <div class="card" style="padding:4px 6px;overflow-x:auto">
      <table class="ref"><thead><tr><th>Feature</th><th>Benign</th><th>Malignant</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:8px 4px">Pathology MCQ.pdf · Part III, Section B (essay / short answer Q1)</p>
    <div class="section-title"><span>How it works</span></div>
    <div class="card settings-list">
      <div class="row"><span>Practice<small>See the answer and Arabic explanation right after each pick.</small></span></div>
      <div class="row"><span>Mock exam<small>Timed, answers hidden until you submit, then a full review.</small></span></div>
      <div class="row"><span>Smart review<small>Missed questions come back after 10 min, then 1, 3, 7, 14 and 30 days as you get them right. “Quick 10” serves them first.</small></span></div>
      <div class="row"><span>Swipe & shortcuts<small>Swipe left/right between questions. On a keyboard: A–E or 1–5 to answer, ← → to move, F to flag, Enter for next.</small></span></div>
      <div class="row"><span>Install<small>Add to Home Screen (Safari share menu or Chrome ⋮ menu) to use it like an app, even offline.</small></span></div>
    </div>
    <p class="footer-note">Made for 3rd-year pathology at University of Al-Ameed · <a href="classic.html">Classic version</a></p>
  </div>`;
}

/* ---------- settings ---------- */
function openSettings() {
  const seg = v => `<button data-theme="${v}" aria-pressed="${S.theme === v}">${v[0].toUpperCase() + v.slice(1)}</button>`;
  const sheet = openSheet(`<h3>Settings</h3>
    <div class="field"><div class="lbl">Appearance</div><div class="seg">${seg('system')}${seg('light')}${seg('dark')}</div></div>
    <div class="field"><div class="lbl">Your progress</div>
      <div class="card settings-list" style="box-shadow:none">
        <button class="row" data-act="export"><span>Export progress<small>Download a backup file — move it to another device.</small></span>${ic('download')}</button>
        <label class="row" style="cursor:pointer"><span>Import progress<small>Load a backup file.</small></span>${ic('upload')}<input type="file" accept="application/json,.json" id="import-file" class="sr"></label>
        <button class="row danger" data-act="reset"><span>Reset everything<small>Clears answers, flags and history.</small></span>${ic('trash')}</button>
      </div></div>`);
  sheet.addEventListener('click', e => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    S.theme = b.dataset.theme; applyTheme(); save();
    $$('[data-theme]', sheet).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (route() === 'home') viewHome();
  });
  $('#import-file', sheet).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const p = JSON.parse(await f.text());
      if (!p || typeof p.answers !== 'object') throw 0;
      localStorage.setItem(KEY, JSON.stringify(p));
      Object.assign(S, { answers: {}, flags: {}, srs: {}, history: [], days: {}, session: null });
      load(); applyTheme(); closeSheet(); render(); toast('Progress imported ✓');
    } catch (err) { toast('That file isn’t a valid backup.'); }
  });
}
function exportProgress() {
  save();
  const blob = new Blob([localStorage.getItem(KEY) || '{}'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pathology-mcq-progress-${dayKey()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Backup downloaded');
}
function confirmReset() {
  openSheet(`<h3>Reset everything?</h3><p class="sub">This clears all answers, flags, history and your current session. It can’t be undone.</p>
    <div class="sheet-foot"><button class="btn block" style="background:var(--bad);color:#fff;border-color:transparent" data-act="reset-now">Reset all progress</button>
    <button class="btn ghost block" data-act="close-sheet" data-autofocus>Cancel</button></div>`);
}

/* ================= router ================= */
const route = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'home');
function render() {
  const r = route();
  if (r !== 'quiz') stopTimer();
  closeSheet(true);
  document.body.classList.toggle('quiz', r === 'quiz');
  $$('.tab').forEach(t => t.toggleAttribute('aria-current', false));
  const tab = $(`.tab[data-tab="${r}"]`); if (tab) tab.setAttribute('aria-current', 'page');
  ({ home: viewHome, quiz: viewQuiz, results: viewResults, browse: viewBrowse, progress: viewProgress, notes: viewNotes }[r] || viewHome)();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', render);

/* ================= events ================= */
document.addEventListener('click', e => {
  const opt = e.target.closest('.opt');
  if (opt && !opt.disabled && route() === 'quiz') { pick(+opt.dataset.opt); return; }
  const j = e.target.closest('[data-jump]');
  if (j) { closeSheet(); jump(+j.dataset.jump); return; }
  const bchip = e.target.closest('[data-b]');
  if (bchip) { B[bchip.dataset.b] = bchip.dataset.v; B.limit = 25; $$(`[data-b="${bchip.dataset.b}"]`).forEach(c => c.setAttribute('aria-pressed', String(c === bchip))); drawBrowse(); return; }
  const a = e.target.closest('[data-act]'); if (!a || a.disabled) return;
  const s = S.session;
  switch (a.dataset.act) {
    case 'theme': S.theme = isDark() ? 'light' : 'dark'; applyTheme(); save(); a.innerHTML = ic(isDark() ? 'sun' : 'moon'); break;
    case 'settings': openSettings(); break;
    case 'resume': location.hash = '#/quiz'; break;
    case 'quick': startSession({ title: 'Quick 10', ids: quickIds(10), shuffle: false }); break;
    case 'mistakes': startSession({ title: 'Fix mistakes', ids: wrongIds() }); break;
    case 'flagged': startSession({ title: 'Flagged questions', ids: flagIds() }); break;
    case 'setup': openSetup(a.dataset.mode ? { mode: a.dataset.mode } : { mode: 'practice' }); break;
    case 'unit': startUnit(a.dataset.key); break;
    case 'unit-wrong': { const u = UNIT.get(a.dataset.key); startSession({ title: unitLabel(u) + ' · mistakes', ids: wrongIds(u.ids) }); break; }
    case 'quit':
      if (s && !s.done) { save(); toast('Saved — continue anytime from Home'); }
      location.hash = s && s.done ? '#/results' : '#/';
      break;
    case 'flag': { const q = curQ(); if (S.flags[q.id]) delete S.flags[q.id]; else { S.flags[q.id] = true; haptic(8); } save(); a.setAttribute('aria-pressed', String(!!S.flags[q.id])); toast(S.flags[q.id] ? 'Flagged for later' : 'Flag removed'); break; }
    case 'grid': openGrid(); break;
    case 'prev': move(-1); break;
    case 'next': move(1); break;
    case 'finish': closeSheet(true); confirmFinish(); break;
    case 'finish-now': closeSheet(true); finishSession(); break;
    case 'results': location.hash = '#/results'; break;
    case 'review': s.idx = 0; save(); location.hash = '#/quiz'; break;
    case 'redo': startSession({ title: 'Retry misses', ids: s.qids.filter(id => s.picks[id] !== BY_ID.get(id).answerIndex) }); break;
    case 'home': location.hash = '#/'; break;
    case 'close-sheet': closeSheet(); break;
    case 'more': B.limit += 25; drawBrowse(); break;
    case 'practice-list': startSession({ title: B.q.trim() ? `Search: ${B.q.trim()}` : 'Browse selection', ids: browseMatches().map(q => q.id) }); break;
    case 'export': exportProgress(); break;
    case 'reset': confirmReset(); break;
    case 'reset-now':
      Object.assign(S, { answers: {}, flags: {}, srs: {}, history: [], days: {}, session: null });
      save(); closeSheet(); location.hash = '#/'; render(); toast('Progress reset');
      break;
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('.scrim')) { closeSheet(); e.preventDefault(); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey || $('.scrim')) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
  if (route() !== 'quiz' || !S.session) return;
  const k = e.key.toLowerCase();
  const map = { a: 0, b: 1, c: 2, d: 3, e: 4, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4 };
  if (k === 'arrowright') move(1);
  else if (k === 'arrowleft') move(-1);
  else if (k === 'enter') { if (!(document.activeElement && document.activeElement.tagName === 'BUTTON')) move(1); else return; }
  else if (k === 'f') { const fb = $('#flagbtn'); fb && fb.click(); }
  else if (k in map) pick(map[k]);
  else return;
  e.preventDefault();
});

document.addEventListener('visibilitychange', () => { if (document.hidden && S.session && !S.session.done && route() === 'quiz') save(); });

/* ================= boot ================= */
load();
applyTheme();
render();
