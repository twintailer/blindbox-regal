import { applyOps, dropSaved, empty, load, save } from './sync.js?v=4';

const LINES = { nyota: 'Nyota', skullpanda: 'Skullpanda', 'peach-riot': 'Peach Riot', azura: 'Azura' };
const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get: (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};

const series = await fetch('figures.json?v=4').then(r => r.json());
const figures = new Map(series.flatMap(s => s.items.map(f => [f.id, { year: s.year, ...f, series: s }])));

let key = store.get('regal-key', null);
let saved = store.get('regal-stand', empty()); // letzter bekannter Stand vom Server
let ops = store.get('regal-offen', {});        // eigene, noch nicht gespeicherte Änderungen
let line = 'alle';
let keyRejected = false;
let current = applyOps(saved, ops);

const has = id => id in current.owned;
const wished = id => id in current.wish;
const skipped = id => id in current.skip && !has(id);
const inLine = s => line === 'alle' || s.line === line;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ---------- Bausteine ---------- */

const picture = (f, size) => f.noimg
  ? `<span class="noimg">Noch kein Foto</span>`
  : `<img src="img/${esc(f.id)}.webp" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;

const secretTag = f => 'secret' in f ? `<span class="secret">${f.super ? 'Super Secret' : 'Secret'}${f.secret ? ` ${esc(f.secret)}` : ''}</span>` : '';

const toggles = f => key ? `
  <span class="toggles">
    <button type="button" class="own" data-own="${esc(f.id)}" aria-pressed="${has(f.id)}" aria-label="${esc(f.name)}: Hab ich"><span aria-hidden="true">✓</span></button>
    <button type="button" class="wish" data-wish="${esc(f.id)}" aria-pressed="${wished(f.id)}" aria-label="${esc(f.name)}: Wunschliste"><span aria-hidden="true">♥</span></button>
    <button type="button" class="skip" data-skip="${esc(f.id)}" aria-pressed="${skipped(f.id)}" aria-label="${esc(f.name)}: Will ich nicht haben"><span aria-hidden="true">✕</span></button>
  </span>` : '';

const card = f => `
  <li class="card" data-id="${esc(f.id)}" data-owned="${has(f.id)}" data-wished="${wished(f.id)}" data-skipped="${skipped(f.id)}">
    <button type="button" class="look" data-look="${esc(f.id)}">
      <span class="pic">${picture(f, 480)}${secretTag(f)}</span>
      <span class="name">${esc(f.name)}</span>
      <span class="state"></span>
    </button>${toggles(f)}
  </li>`;

const count = s => s.items.filter(f => has(f.id)).length;

function countText(s) {
  const secrets = s.items.filter(f => 'secret' in f).length;
  const n = count(s);
  if (!n) return `${s.items.length - secrets} Figuren${secrets ? ` + ${plural(secrets, 'Secret', 'Secrets')}` : ''}`;
  return n === s.items.length ? 'Komplett!' : `${n} von ${s.items.length} im Regal`;
}

/* ---------- Ansichten ---------- */

function shelfView() {
  const rows = series.filter(s => inLine(s) && count(s));
  if (!rows.length) return `<div class="empty"><p>${line === 'alle' ? 'Das Regal ist noch leer.' : `Von ${LINES[line]} steht noch nichts im Regal.`}</p>
    <p>${key ? 'Such im Katalog deine erste Figur und tippe auf ✓.' : 'Sobald Figuren abgehakt sind, stehen sie hier.'}</p><a class="main" href="#katalog">Katalog öffnen</a></div>`;
  return rows.map(s => `
    <section class="shelf" data-line="${s.line}">
      <h2>${esc(s.name)} <span>${LINES[s.line]}, ${countText(s)}</span></h2>
      <ul>${s.items.filter(f => has(f.id)).map(f => `
        <li><button type="button" data-look="${esc(f.id)}"><span class="pic">${picture(f, 480)}${secretTag(f)}</span><span class="name">${esc(f.name)}</span></button></li>`).join('')}
      </ul>
    </section>`).join('');
}

const openSeries = new Set();

function catalogueView() {
  const words = $('#search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = text => words.every(w => text.toLowerCase().includes(w));
  const rows = series.filter(inLine).map(s => {
    const head = `${LINES[s.line]} ${s.name} ${s.year}`;
    return { s, items: matches(head) ? s.items : s.items.filter(f => matches(`${head} ${f.year ?? ''} ${f.name}${'secret' in f ? ' secret' : ''}`)) };
  }).filter(r => r.items.length);
  if (!rows.length) return `<div class="empty"><p>Nichts gefunden.</p><p>Prüf die Schreibweise oder wähl oben „Alle“.</p></div>`;
  const open = s => words.length ? rows.length <= 6 || rows[0].s === s : openSeries.has(s.id);
  return rows.map(({ s, items }) => `
    <details class="series" data-line="${s.line}" data-series="${s.id}"${open(s) ? ' open' : ''}>
      <summary>
        <span class="cover">${picture(s.items.find(f => !f.noimg), 480)}</span>
        <span class="title"><b>${esc(s.name)}</b><span>${LINES[s.line]}, ${s.year}${s.note ? `, ${esc(s.note)}` : ''}</span></span>
        <span class="progress"><span class="count">${countText(s)}</span><progress max="${s.items.length}" value="${count(s)}" aria-hidden="true"></progress></span>
      </summary>
      <ul class="grid">${items.map(card).join('')}</ul>
    </details>`).join('');
}

function wishView() {
  const items = [...figures.values()].filter(f => wished(f.id) && inLine(f.series));
  if (!items.length) return `<div class="empty"><p>Keine Wünsche${line === 'alle' ? '' : ` bei ${LINES[line]}`}.</p>
    <p>${key ? 'Tippe im Katalog auf ♥, um dir eine Figur zu merken.' : 'Gemerkte Figuren erscheinen hier.'}</p><a class="main" href="#katalog">Katalog öffnen</a></div>`;
  return `<ul class="grid">${items.map(card).join('')}</ul>`;
}

const VIEWS = { regal: shelfView, katalog: catalogueView, wunschliste: wishView };
const tab = () => { const t = location.hash.slice(1); return t in VIEWS ? t : 'regal'; };

function render() {
  const t = tab();
  document.querySelectorAll('.tabs a').forEach(a => a.hash === `#${t}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#searchbox').hidden = t !== 'katalog';
  $('#view').innerHTML = VIEWS[t]();
  $('#keybutton').textContent = key ? 'Dieses Gerät ist freigeschaltet' : 'Bearbeiten freischalten';
  totals();
}

function totals() {
  const all = [...figures.values()];
  $('#total').textContent = `${all.filter(f => has(f.id)).length} von ${all.length} Figuren gesammelt`;
  document.querySelectorAll('#lines [data-count]').forEach(el => {
    const items = all.filter(f => f.series.line === el.dataset.count);
    el.textContent = `${items.filter(f => has(f.id)).length}/${items.length}`;
  });
}

// Nur das Geänderte anfassen, damit Scrollposition und offene Serien bleiben.
function refresh(id) {
  document.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`).forEach(el => {
    el.dataset.owned = has(id);
    el.dataset.wished = wished(id);
    el.dataset.skipped = skipped(id);
    el.querySelector('.own')?.setAttribute('aria-pressed', has(id));
    el.querySelector('.wish')?.setAttribute('aria-pressed', wished(id));
    el.querySelector('.skip')?.setAttribute('aria-pressed', skipped(id));
  });
  const s = figures.get(id).series;
  const row = document.querySelector(`[data-series="${CSS.escape(s.id)}"]`);
  if (row) {
    row.querySelector('.count').textContent = countText(s);
    row.querySelector('progress').value = count(s);
  }
  if ($('#figure').open) figureDialog(id);
  totals();
}

/* ---------- Einzelansicht ---------- */

let browse = [], shown; // Reihenfolge beim Öffnen festhalten, damit die Liste beim Blättern nicht wegrutscht

function openFigure(id) {
  browse = [...document.querySelectorAll('#view [data-look]')].map(el => el.dataset.look);
  document.querySelectorAll('.step').forEach(b => { b.hidden = browse.length < 2; });
  figureDialog(id);
  $('#figure').showModal();
}

const neighbour = by => browse[(browse.indexOf(shown) + by + browse.length) % browse.length];

function step(by) {
  if (browse.length < 2) return;
  figureDialog(neighbour(by), by > 0 ? 'next' : 'prev');
  const ahead = figures.get(neighbour(by));
  if (!ahead.noimg) new Image().src = `img/${ahead.id}.webp`;
}

function figureDialog(id, direction = '') {
  const f = figures.get(id);
  shown = id;
  $('#figure').dataset.direction = direction;
  $('#fig-stage').dataset.line = f.series.line;
  $('#fig-stage').dataset.skipped = skipped(id);
  $('#fig-pic').innerHTML = picture(f, 480) + secretTag(f);
  if ($('#fig-name').textContent !== f.name) $('#fig-name').textContent = f.name;
  $('#fig-body').innerHTML = `
    <p>${LINES[f.series.line]}, ${esc(f.series.name)}, ${f.year}</p>
    ${key ? `<div class="actions">
      <button type="button" class="main" data-own="${esc(id)}" aria-pressed="${has(id)}">${has(id) ? '✓ Hab ich' : 'Hab ich'}</button>
      <button type="button" class="second" data-wish="${esc(id)}" aria-pressed="${wished(id)}">♥ Wunschliste</button>
      <button type="button" class="second" data-skip="${esc(id)}" aria-pressed="${skipped(id)}">✕ Will ich nicht</button>
    </div>` : `<p class="note">${has(id) ? '✓ Steht im Regal' : wished(id) ? '♥ Steht auf der Wunschliste' : skipped(id) ? '✕ Will ich nicht haben' : 'Noch nicht in der Sammlung'}</p>`}`;
}

/* ---------- Ändern und Speichern ---------- */

function change(id, patch) {
  ops = { ...ops, [id]: { ...ops[id], ...patch } };
  store.set('regal-offen', ops);
  current = applyOps(saved, ops);
  refresh(id);
  queueFlush();
}

const status = text => { $('#status').textContent = text; };
let timer, flushing = false;
const queueFlush = (ms = 1200) => { status('Speichert …'); clearTimeout(timer); timer = setTimeout(flush, ms); };

async function flush() {
  if (flushing || !key || !Object.keys(ops).length) return;
  flushing = true;
  const sent = structuredClone(ops);
  try {
    saved = await save(key, sent);
    ops = dropSaved(ops, sent);
    store.set('regal-stand', saved);
    store.set('regal-offen', ops);
    current = applyOps(saved, ops);
    status('Gespeichert');
    flushing = false;
    if (Object.keys(ops).length) queueFlush();
  } catch (err) {
    flushing = false;
    keyRejected = !!err.badKey;
    status(err.badKey
      ? 'Nicht gespeichert: Der Schlüssel ist abgelaufen oder ungültig. Bitte neu freischalten. Deine Änderungen bleiben auf diesem Gerät.'
      : 'Noch nicht gespeichert. Deine Änderungen bleiben auf diesem Gerät und werden nachgeholt.');
    if (!err.badKey) { clearTimeout(timer); timer = setTimeout(flush, 30000); }
  }
}

async function pull() {
  if (flushing) return;
  try {
    const fresh = await load(key);
    if (flushing) return;
    const before = JSON.stringify(current);
    saved = fresh;
    store.set('regal-stand', saved);
    current = applyOps(saved, ops);
    if (JSON.stringify(current) !== before) render();
    if (key && Object.keys(ops).length) queueFlush(0);
    else status('');
  } catch (err) {
    keyRejected = !!(err.badKey && key);
    status(keyRejected
      ? 'Der Schlüssel ist abgelaufen oder ungültig. Bitte neu freischalten.'
      : 'Keine Verbindung. Du siehst den zuletzt geladenen Stand.');
  }
}

/* ---------- Bedienung ---------- */

const today = () => new Date().toLocaleDateString('sv');

document.addEventListener('click', e => {
  const t = e.target.closest('[data-own],[data-wish],[data-skip],[data-look],[data-step],[data-close]');
  if (!t) return;
  const { own, wish, skip, look } = t.dataset;
  if (own) change(own, has(own) ? { owned: null } : { owned: today(), wish: null, skip: null });
  else if (wish) change(wish, wished(wish) ? { wish: null } : { wish: today(), skip: null });
  else if (skip) change(skip, skipped(skip) ? { skip: null } : { skip: today(), owned: null, wish: null });
  else if (look) openFigure(look);
  else if (t.dataset.step) step(Number(t.dataset.step));
  else t.closest('dialog').close();
});
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
document.addEventListener('keydown', e => {
  if (!$('#figure').open || e.altKey || e.ctrlKey || e.metaKey) return;
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (by) { e.preventDefault(); step(by); }
});

let swipe = null;
$('#figure').addEventListener('touchstart', e => { swipe = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
$('#figure').addEventListener('touchend', e => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.clientX, dy = e.changedTouches[0].clientY - swipe.clientY;
  swipe = null;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
});
$('#figure').addEventListener('close', () => { if (tab() !== 'katalog') render(); });

$('#view').addEventListener('toggle', e => {
  if ($('#search').value || !e.target.isConnected) return;
  const id = e.target.dataset?.series;
  if (id) e.target.open ? openSeries.add(id) : openSeries.delete(id);
}, true);

$('#lines').insertAdjacentHTML('beforeend', [['alle', 'Alle'], ...Object.entries(LINES)].map(([id, name]) => `
  <label data-line="${id}"><input type="radio" name="line" value="${id}"${id === line ? ' checked' : ''}><span>${name}${id === 'alle' ? '' : ` <small data-count="${id}"></small>`}</span></label>`).join(''));
$('#lines').addEventListener('change', e => { line = e.target.value; render(); });
$('#search').addEventListener('input', render);

$('#keybutton').addEventListener('click', () => {
  $('#key-off').hidden = !!key && !keyRejected;
  $('#key-on').hidden = !key || keyRejected;
  $('#keyerror').textContent = '';
  $('#key').showModal();
});
$('#keyform').addEventListener('submit', async e => {
  e.preventDefault();
  const input = $('#keyinput'), candidate = input.value.trim(), button = e.target.querySelector('button');
  button.disabled = true;
  $('#keyerror').textContent = '';
  try {
    // Echter Schreibtest: Leserechte allein würden sonst erst beim ersten Häkchen auffallen.
    saved = await save(candidate, ops, 'Gerät freigeschaltet');
    key = candidate;
    keyRejected = false;
    ops = {};
    store.set('regal-key', key);
    store.set('regal-stand', saved);
    store.set('regal-offen', ops);
    current = saved;
    input.value = '';
    $('#key').close();
    render();
    status('Freigeschaltet. Du kannst jetzt Figuren abhaken.');
  } catch (err) {
    $('#keyerror').textContent = err.badKey
      ? 'Das klappt mit diesem Schlüssel nicht. Prüf, ob blindbox-regal ausgewählt ist und Contents auf „Read and write“ steht.'
      : 'Keine Verbindung zu GitHub. Prüf das Internet und versuch es noch einmal.';
  }
  button.disabled = false;
});
$('#keyremove').addEventListener('click', () => {
  if (Object.keys(ops).length && !confirm('Es gibt noch nicht gespeicherte Änderungen. Trotzdem entfernen?')) return;
  localStorage.removeItem('regal-key');
  key = null;
  ops = {};
  store.set('regal-offen', ops);
  current = saved;
  $('#key').close();
  render();
  status('');
});

addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
addEventListener('online', pull);
document.addEventListener('visibilitychange', () => document.hidden ? flush() : pull());

openSeries.add(series[0].id);
render();
pull();
