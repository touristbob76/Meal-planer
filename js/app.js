import { db, requestPersistence } from './db.js';
import { estimateRecipe } from './nutrition.js';
import { LIBRARY, LIBRARY_VERSION } from './library/index.js';
import { importFromURL, parsePastedText, guessCuisine, testHelper } from './importer.js';
import { listAreas, loadArea, unhealthyReason } from './mealdb.js';
import {
  DAY_NAMES, TYPES, SIDE_KINDS, MAX_SIDES, ymd, addDays, weekStartFor, fmtDate, parseYMD, dayName, emptyPlan, emptyPlate,
  isMainType, plateInfo, portionFactor, expandWeek, makeContext, generateWeek, swapDay, swapSide, buildPlate,
  buildShoppingList, dressingNeeds, foodsIn, weekFreshKeys, sharedWith, sideTbsp,
} from './planner.js';

const DEFAULT_SETTINGS = {
  kcalTarget: 2000, diners: 2, lunchPortions: 1, autoPortion: true, portionMin: 0.5, portionMax: 2, weekStartDay: 1,
  genCuisines: [], likes: [], dislikes: [], overlap: 'some', fetchHelper: '',
};
const BASE_CUISINES = ['American', 'Italian', 'Mexican', 'Asian', 'Indian', 'Mediterranean', 'Middle Eastern', 'French', 'Other'];

const state = {
  recipes: [], byId: {}, settings: { ...DEFAULT_SETTINGS }, plans: {},
  week: null, q: '', cuisine: '', rtype: 'dinners', hideDisliked: false, draft: null, browse: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = n => Math.round(n || 0).toLocaleString();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmtF = f => (f === 1 ? '1 portion' : `${f}× portion`);
/** Recipes shown in lists. Retired ones are kept only so weeks already planned still work. */
const active = () => state.recipes.filter(r => !r.retired);
const typeLabel = r => (r.type === 'side' ? `${SIDE_KINDS[r.sideKind] || ''} side` : TYPES[r.type] || 'Whole meal');
const tbspTxt = t => `${+t.toFixed(1)} tbsp`;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}
function cuisines() {
  const set = new Set(BASE_CUISINES);
  state.recipes.forEach(r => r.cuisine && r.cuisine !== 'Any' && set.add(r.cuisine));
  return [...set];
}
const disliked = r => foodsIn(r, state.settings.dislikes);
const liked = r => foodsIn(r, state.settings.likes);
const ctxFor = (prevPlan) => makeContext(state.recipes, state.settings, new Set((prevPlan?.days || []).map(d => d.main).filter(Boolean)));

// ---------- data ----------
function indexRecipes() {
  state.recipes.sort((a, b) => a.name.localeCompare(b.name));
  state.byId = Object.fromEntries(state.recipes.map(r => [r.id, r]));
}
function withNutrition(r) {
  if (r.kcal && !r.kcalAuto) return r;
  const e = estimateRecipe(r.ingredients, r.servings).perServing;
  return { ...r, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, kcalAuto: true };
}
async function saveRecipe(r) {
  await db.put('recipes', r);
  const i = state.recipes.findIndex(x => x.id === r.id);
  if (i >= 0) state.recipes[i] = r; else state.recipes.push(r);
  indexRecipes();
}
async function deleteRecipe(id) { await db.del('recipes', id); state.recipes = state.recipes.filter(r => r.id !== id); indexRecipes(); }

/** Add or update the built-in library, keeping your ratings and anything you edited. */
async function syncLibrary(force = false) {
  const ver = await db.getKV('libraryVersion', 0);
  if (!force && (ver >= LIBRARY_VERSION || (await db.getKV('libraryRemoved', false)))) return 0;
  const list = [];
  for (const lib of LIBRARY) {
    const cur = state.byId[lib.id];
    if (cur?.userEdited) continue;
    list.push(withNutrition({ ...lib, pack: 'starter', rating: cur?.rating || 0, created: cur?.created || Date.now() }));
  }
  await db.putMany('recipes', list);
  for (const r of list) { const i = state.recipes.findIndex(x => x.id === r.id); if (i >= 0) state.recipes[i] = r; else state.recipes.push(r); }
  await retireOld();
  indexRecipes();
  await db.setKV('libraryVersion', LIBRARY_VERSION);
  await db.setKV('libraryRemoved', false);
  return list.length;
}

/** Built-in recipes dropped from the library: delete them, but hide (not delete) any that a saved week uses.
    Recipes you edited or gave a thumbs up stay as they are. */
async function retireOld() {
  const ids = new Set(LIBRARY.map(r => r.id));
  const old = state.recipes.filter(r => r.pack === 'starter' && !ids.has(r.id) && !r.userEdited && r.rating !== 1);
  if (!old.length) return;
  const used = new Set();
  for (const p of await db.all('plans')) {
    for (const d of [...(p.days || []), p.firstLunch]) if (d) [d.main, ...(d.sides || []), ...Object.values(d.dressings || {})].forEach(id => used.add(id));
  }
  for (const r of old) { if (used.has(r.id)) { r.retired = true; await db.put('recipes', r); } else await db.del('recipes', r.id); }
  state.recipes = state.recipes.filter(r => !old.includes(r) || r.retired);
}

async function getPlan(ws) {
  if (!state.plans[ws]) state.plans[ws] = { ...emptyPlan(ws), ...((await db.get('plans', ws)) || {}) };
  return state.plans[ws];
}
async function savePlan(plan) { state.plans[plan.weekStart] = plan; await db.put('plans', plan); }
async function saveSettings() { await db.setKV('settings', state.settings); }

// ---------- routing ----------
const TAB_OF = { recipe: 'recipes', edit: 'recipes', import: 'recipes', browse: 'recipes' };
function route() {
  const h = location.hash.slice(1) || 'plan';
  const [view, arg] = h.split('/');
  $$('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === (TAB_OF[view] || view)));
  window.scrollTo(0, 0);
  state.rt = (state.rt || 0) + 1;
  const views = { plan: viewPlan, recipes: viewRecipes, recipe: viewRecipe, edit: viewEdit, import: viewImport, browse: viewBrowse, shop: viewShop, settings: viewSettings };
  (views[view] || viewPlan)($('#main'), arg ? decodeURIComponent(arg) : null);
}
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };

// ---------- modal + picker ----------
function openModal(html, onMount) { $('#modal-body').innerHTML = html; $('#modal').showModal(); onMount?.($('#modal-body')); }
function closeModal() { $('#modal').close(); }

function badges(r, freshKeys) {
  const out = [];
  if (r.rating === 1) out.push('<span class="b up">👍</span>');
  if (r.rating === -1) out.push('<span class="b down">👎</span>');
  const d = disliked(r); if (d.length) out.push(`<span class="b bad">✕ ${esc(d.join(', '))}</span>`);
  const l = liked(r); if (l.length) out.push(`<span class="b good">♥ ${esc(l.join(', '))}</span>`);
  if (freshKeys) { const s = sharedWith(r, freshKeys); if (s.length) out.push(`<span class="b share">🛒 uses ${esc(s.slice(0, 3).join(', '))}</span>`); }
  return out.join(' ');
}

/** Generic recipe chooser. opts: { title, filter(r), onPick(id), freshKeys, ideal } */
function pickRecipe(opts) {
  const s = state.settings;
  openModal(`
    <h2>${esc(opts.title)}</h2>
    <div class="row gap"><input id="pk-q" type="search" placeholder="Search" autocomplete="off">
      <select id="pk-c"><option value="">All cuisines</option>${cuisines().map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <label class="check small"><input type="checkbox" id="pk-hide" checked> Hide foods I dislike</label>
    <div id="pk-list" class="pick-list"></div>
    <div class="row end"><button class="btn ghost" id="pk-cancel">Cancel</button></div>`, root => {
    const draw = () => {
      const q = $('#pk-q', root).value.toLowerCase(); const c = $('#pk-c', root).value; const hide = $('#pk-hide', root).checked;
      const score = r => (opts.freshKeys ? sharedWith(r, opts.freshKeys).length * 3 : 0) + (r.rating || 0) * 2 + liked(r).length
        - (opts.ideal && r.kcal ? Math.abs(r.kcal - opts.ideal) / 150 : 0);
      const list = active()
        .filter(opts.filter)
        .filter(r => (!c || r.cuisine === c || r.cuisine === 'Any') && (!hide || !disliked(r).length))
        .filter(r => !q || (r.name + ' ' + (r.tags || []).join(' ') + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q))
        .sort((a, b) => score(b) - score(a)).slice(0, 150);
      $('#pk-list', root).innerHTML = list.length ? list.map(r => `
        <button class="pick" data-id="${esc(r.id)}"><span class="name">${esc(r.name)}</span>
          <span class="meta">${esc(typeLabel(r))} · ${esc(r.cuisine || '—')} · ${n0(r.kcal)} kcal${r.type === 'dressing' ? '/tbsp' : ''}</span>
          <span class="badges">${badges(r, opts.freshKeys)}</span></button>`).join('') : '<p class="muted">Nothing matches.</p>';
    };
    draw();
    $('#pk-q', root).addEventListener('input', draw);
    $('#pk-c', root).addEventListener('change', draw);
    $('#pk-hide', root).addEventListener('change', draw);
    $('#pk-list', root).addEventListener('click', e => { const b = e.target.closest('.pick'); if (b) { closeModal(); opts.onPick(b.dataset.id); } });
    $('#pk-cancel', root).addEventListener('click', closeModal);
  });
}

// ---------- Plan ----------
function weekHeader(ws, label) {
  const thisWeek = weekStartFor(new Date(), state.settings.weekStartDay);
  return `<div class="week-nav">
    <button class="icon-btn" data-wk="-7" aria-label="Previous week">‹</button>
    <div class="week-title"><div class="small muted">${esc(label)}</div><b>${fmtDate(ws)} – ${fmtDate(addDays(ws, 6))}</b>
      ${ws !== thisWeek ? '<button class="link small" data-wk="today">Back to this week</button>' : '<div class="small muted">This week</div>'}</div>
    <button class="icon-btn" data-wk="7" aria-label="Next week">›</button></div>`;
}
function bindWeekNav(root, rerender) {
  $$('[data-wk]', root).forEach(b => b.addEventListener('click', () => {
    state.week = b.dataset.wk === 'today' ? weekStartFor(new Date(), state.settings.weekStartDay) : addDays(state.week, +b.dataset.wk);
    rerender();
  }));
}

async function viewPlan(main) {
  const s = state.settings;
  const tok = state.rt;
  const plan = await getPlan(state.week);
  const prev = await getPlan(addDays(state.week, -7));
  if (tok !== state.rt) return;
  const rows = expandWeek(plan, prev, state.byId, s);
  const planned = rows.filter(r => r.dinner).length;
  const full = rows.filter(r => r.dinner && r.lunch);
  const avg = full.length ? full.reduce((a, r) => a + r.totalKcal, 0) / full.length : 0;
  const dress = dressingNeeds(plan, state.byId, s);
  const today = ymd(new Date());
  main.innerHTML = `
    ${weekHeader(state.week, 'Meal plan')}
    <div class="card summary">
      <div><div class="big">${planned}/7</div><div class="small muted">dinners planned</div></div>
      <div><div class="big">${avg ? n0(avg) : '—'}</div><div class="small muted">avg kcal/day (target ${n0(s.kcalTarget)})</div></div>
      <div class="col gap-s"><button class="btn primary" id="gen">${planned ? 'Fill / regenerate' : 'Generate week'}</button>
        <button class="btn ghost small" id="clear">Clear unlocked</button></div>
    </div>
    ${dress.length ? `<div class="card makeahead"><h3>🫙 Make ahead</h3>${dress.map(d => `
      <div class="ma-row"><a href="#recipe/${encodeURIComponent(d.recipe.id)}">${esc(d.recipe.name)}</a>
        <span class="meta">${d.tbsp} tbsp this week · ${d.batches} batch${d.batches > 1 ? 'es' : ''} (makes ${d.yieldTbsp} tbsp, keeps ${d.recipe.keepsDays || 7} days)${d.made ? ' · ✓ made' : ''}</span></div>`).join('')}</div>` : ''}
    <p class="hint">Dinner makes extra so you take one portion for lunch the next day. 🔒 Lock what you want to keep, then regenerate the rest.</p>
    <div class="days">${rows.map(r => dayCard(r, plan, today)).join('')}</div>`;
  bindWeekNav(main, () => viewPlan(main));

  $('#gen', main).addEventListener('click', async () => {
    const ctx = ctxFor(prev);
    if (!ctx.mains.length) { toast('No dinners available. Check dislikes and ratings.'); return; }
    $('#gen', main).textContent = 'Planning…';
    await new Promise(r => setTimeout(r, 30));
    await savePlan(generateWeek(plan, ctx)); toast('Week planned'); viewPlan(main);
  });
  $('#clear', main).addEventListener('click', async () => {
    await savePlan({ ...plan, days: plan.days.map(d => (d.locked ? d : emptyPlate())) }); viewPlan(main);
  });
  main.querySelector('.days').addEventListener('click', e => onDayAction(e, plan, prev, main));
}

function plateLine(info) {
  if (!info) return '';
  const parts = [info.main.name, ...info.sides.map(x => x.name)];
  return parts.map(esc).join(' + ');
}

function dayCard(r, plan, today) {
  const s = state.settings;
  const day = plan.days[r.i];
  const pct = Math.min(130, (r.totalKcal / s.kcalTarget) * 100);
  const diff = r.totalKcal - s.kcalTarget;
  const status = !r.totalKcal ? '' : Math.abs(diff) <= s.kcalTarget * 0.08 ? 'ok' : diff > 0 ? 'over' : 'under';
  const isToday = r.date === today;
  const lunch = r.lunch
    ? `<div class="meal lunch"><span class="tag">Lunch</span><div class="body">
        <div class="meal-name">${plateLine(r.lunch)}</div>
        <div class="meta">${r.lunchSource === 'leftover' ? 'leftovers' : 'picked'} · ${fmtF(r.lunch.factor)} · ${n0(r.lunch.kcal)} kcal</div>
        ${r.i === 0 && r.lunchSource === 'picked' ? '<button class="mini" data-act="clear-lunch" data-day="0">✕ Remove lunch</button>' : ''}</div></div>`
    : `<div class="meal lunch empty"><span class="tag">Lunch</span><div class="body">
        ${r.i === 0 ? '<button class="link" data-act="pick-lunch" data-day="0">+ Pick a lunch</button>' : `<span class="muted small">Plan yesterday's dinner for leftovers</span>`}</div></div>`;
  let dinner;
  if (r.dinner) {
    const d = r.dinner;
    const sidesHTML = d.sides.map((x, idx) => {
      const dr = d.dress.find(z => z.side.id === x.id);
      return `<div class="side-row">
        <span class="plus">+</span><div class="side-main"><button class="link side-name" data-act="open" data-id="${esc(x.id)}">${esc(x.name)}</button>
          <span class="meta"> · ${esc(SIDE_KINDS[x.sideKind] || 'side')}</span>
          ${dr ? `<div class="dress"><button class="link" data-act="open" data-id="${esc(dr.dressing.id)}">${esc(dr.dressing.name)}</button>: <b>${tbspTxt(dr.tbsp)}</b> per serving${d.factor !== 1 ? ` (your plate ${tbspTxt(dr.tbsp * d.factor)})` : ''} <button class="mini" data-act="dress-swap" data-day="${r.i}" data-side="${esc(x.id)}">Change</button></div>`
            : x.sideKind === 'salad' ? `<div class="dress"><button class="mini" data-act="dress-swap" data-day="${r.i}" data-side="${esc(x.id)}">+ Pick dressing</button></div>` : ''}</div>
        <div class="side-acts"><button class="mini" data-act="side-swap" data-day="${r.i}" data-idx="${idx}" aria-label="Swap side">↻</button>
          <button class="mini" data-act="side-pick" data-day="${r.i}" data-idx="${idx}" aria-label="Choose side">⋯</button>
          <button class="mini" data-act="side-remove" data-day="${r.i}" data-idx="${idx}" aria-label="Remove side">✕</button></div></div>`;
    }).join('');
    const rateable = r.date < today && !plan.rated?.[r.i];
    dinner = `<div class="meal dinner"><span class="tag">Dinner</span><div class="body">
        <button class="meal-name link" data-act="open" data-id="${esc(d.main.id)}">${esc(d.main.name)}</button>
        <div class="meta">${esc(d.main.cuisine || '')} · ${esc(typeLabel(d.main))} · ${fmtF(d.factor)} · ${n0(d.kcal)} kcal${s.diners > 1 ? ` · cook for ${s.diners} + lunch` : ''}</div>
        <div class="badges">${badges(d.main)}</div>
        ${sidesHTML}
        ${d.sides.length < MAX_SIDES ? `<button class="link small add-side" data-act="side-add" data-day="${r.i}">+ Add a side</button>` : ''}
        <div class="actions">
          <button class="mini ${r.locked ? 'on' : ''}" data-act="lock" data-day="${r.i}">${r.locked ? '🔒 Locked' : '🔓 Lock'}</button>
          <button class="mini" data-act="swap" data-day="${r.i}">↻ Swap meal</button>
          <button class="mini" data-act="pick" data-day="${r.i}">Choose…</button>
          <button class="mini" data-act="remove" data-day="${r.i}" aria-label="Remove dinner">✕</button>
        </div>
        ${rateable ? `<div class="rate">How was it? <button class="mini" data-act="rate" data-day="${r.i}" data-v="1">👍</button><button class="mini" data-act="rate" data-day="${r.i}" data-v="-1">👎</button><button class="link small" data-act="rate" data-day="${r.i}" data-v="0">skip</button></div>` : ''}
      </div></div>`;
  } else {
    dinner = `<div class="meal dinner empty"><span class="tag">Dinner</span><div class="body"><button class="btn small" data-act="pick" data-day="${r.i}">+ Choose dinner</button></div></div>`;
  }
  return `<div class="card day ${isToday ? 'today' : ''}">
    <div class="day-head"><b>${DAY_NAMES[parseYMD(r.date).getDay()]}</b> <span class="muted">${fmtDate(r.date)}</span>${isToday ? ' <span class="pill">Today</span>' : ''}
      <span class="kcal ${status}">${r.totalKcal ? `${n0(r.totalKcal)} / ${n0(s.kcalTarget)} kcal` : ''}</span></div>
    ${r.totalKcal ? `<div class="bar"><span class="${status}" style="width:${pct / 1.3}%"></span><i style="left:${100 / 1.3}%"></i></div>` : ''}
    ${lunch}${dinner}</div>`;
}

async function onDayAction(e, plan, prev, main) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; const i = +b.dataset.day;
  if (act === 'open') return go('recipe/' + encodeURIComponent(b.dataset.id));
  const days = plan.days.map(d => ({ ...d, sides: [...(d.sides || [])], dressings: { ...(d.dressings || {}) } }));
  const save = async p => { await savePlan(p); viewPlan(main); };
  const ctx = () => ctxFor(prev);
  const fresh = () => weekFreshKeys(plan, state.byId, i);
  const dn = dayName(plan.weekStart, i);
  switch (act) {
    case 'lock': days[i].locked = !days[i].locked; return save({ ...plan, days });
    case 'remove': days[i] = emptyPlate(); return save({ ...plan, days });
    case 'swap': return save(swapDay(plan, i, ctx()));
    case 'pick': return pickRecipe({
      title: `Dinner for ${dn}`, filter: isMainType, freshKeys: fresh(), ideal: state.settings.kcalTarget / 2,
      onPick: id => { const c = ctx(); const pl = buildPlate(c, state.byId[id], new Set(days.flatMap(d => d.sides))); days[i] = { ...pl, locked: true }; save({ ...plan, days }); },
    });
    case 'side-swap': return save(swapSide(plan, i, +b.dataset.idx, ctx()));
    case 'side-remove': { const id = days[i].sides[+b.dataset.idx]; days[i].sides.splice(+b.dataset.idx, 1); delete days[i].dressings[id]; return save({ ...plan, days }); }
    case 'side-pick':
    case 'side-add': {
      const idx = act === 'side-pick' ? +b.dataset.idx : days[i].sides.length;
      const cur = state.byId[days[i].sides[idx]];
      return pickRecipe({
        title: `Side for ${dn}`, freshKeys: fresh(),
        filter: r => r.type === 'side' && !days[i].sides.includes(r.id),
        onPick: id => {
          if (cur) delete days[i].dressings[cur.id];
          days[i].sides[idx] = id;
          const sd = state.byId[id];
          if (sd.sideKind === 'salad') { const dflt = state.byId[sd.dressing]; const any = active().find(x => x.type === 'dressing'); const d = dflt || any; if (d) days[i].dressings[id] = d.id; }
          save({ ...plan, days });
        },
      });
    }
    case 'dress-swap': return pickRecipe({
      title: 'Dressing', filter: r => r.type === 'dressing',
      onPick: id => { days[i].dressings[b.dataset.side] = id; save({ ...plan, days }); },
    });
    case 'pick-lunch': return pickRecipe({
      title: 'Lunch for the first day', filter: isMainType,
      onPick: id => save({ ...plan, firstLunch: buildPlate(ctx(), state.byId[id]) }),
    });
    case 'clear-lunch': return save({ ...plan, firstLunch: null });
    case 'rate': {
      const v = +b.dataset.v; const r = state.byId[plan.days[i].main];
      if (r && v) await saveRecipe({ ...r, rating: v });
      toast(v === 1 ? 'Thumbs up: it will come up more often' : v === -1 ? "Thumbs down: it won't be auto-planned" : 'Skipped');
      return save({ ...plan, rated: { ...(plan.rated || {}), [i]: v || 'skip' } });
    }
  }
}

// ---------- Recipes ----------
const RTYPES = { dinners: ['Dinners', r => isMainType(r)], sides: ['Sides', r => r.type === 'side'], dressings: ['Dressings', r => r.type === 'dressing'], all: ['All', () => true] };
function viewRecipes(main) {
  const [, typeFilter] = RTYPES[state.rtype];
  const pool = active().filter(typeFilter);
  const cs = cuisines().filter(c => pool.some(r => r.cuisine === c));
  main.innerHTML = `
    <div class="page-head"><h1>Recipes <span class="muted small">${active().length}</span></h1>
      <div class="row gap-s"><a class="btn small" href="#browse">Browse online</a><a class="btn small" href="#import">Import</a><a class="btn primary small" href="#edit/new">+ Add</a></div></div>
    <div class="seg">${Object.entries(RTYPES).map(([k, [label]]) => `<button class="${state.rtype === k ? 'on' : ''}" data-rt="${k}">${label}</button>`).join('')}</div>
    <input id="rq" type="search" placeholder="Search name, ingredient or tag" value="${esc(state.q)}" autocomplete="off">
    <div class="chips"><button class="chip ${!state.cuisine ? 'on' : ''}" data-c="">All</button>
      <button class="chip ${state.cuisine === '👍' ? 'on' : ''}" data-c="👍">👍 Liked</button>
      ${cs.map(c => `<button class="chip ${state.cuisine === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <label class="check small"><input type="checkbox" id="hd" ${state.hideDisliked ? 'checked' : ''}> Hide recipes with foods I dislike</label>
    <div id="rlist" class="recipe-list"></div>`;
  const draw = () => {
    const q = state.q.toLowerCase();
    const list = pool.filter(r =>
      (!state.cuisine || (state.cuisine === '👍' ? r.rating === 1 : r.cuisine === state.cuisine)) &&
      (!state.hideDisliked || !disliked(r).length) &&
      (!q || (r.name + ' ' + (r.tags || []).join(' ') + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q)));
    $('#rlist', main).innerHTML = list.length ? list.slice(0, 300).map(r => `
      <a class="card recipe-row" href="#recipe/${encodeURIComponent(r.id)}">
        <div class="name">${esc(r.name)}</div>
        <div class="meta">${esc(typeLabel(r))} · ${esc(r.cuisine || '—')} · ${n0(r.kcal)} kcal${r.type === 'dressing' ? '/tbsp' : ''}${r.protein && r.type !== 'dressing' ? ` · ${r.protein} g protein` : ''}${r.time ? ` · ${r.time} min` : ''}</div>
        <div class="badges">${badges(r)}</div></a>`).join('') + (list.length > 300 ? `<p class="muted small">Showing 300 of ${list.length}. Search to narrow down.</p>` : '')
      : `<div class="empty-state"><p>No recipes here.</p><p><a class="btn primary" href="#edit/new">Add a recipe</a> <a class="btn" href="#import">Import from a link</a></p></div>`;
  };
  draw();
  $('#rq', main).addEventListener('input', e => { state.q = e.target.value; draw(); });
  $('#hd', main).addEventListener('change', e => { state.hideDisliked = e.target.checked; draw(); });
  $$('.chip', main).forEach(c => c.addEventListener('click', () => { state.cuisine = c.dataset.c; viewRecipes(main); }));
  $$('[data-rt]', main).forEach(c => c.addEventListener('click', () => { state.rtype = c.dataset.rt; state.cuisine = ''; viewRecipes(main); }));
}

function viewRecipe(main, id) {
  const r = state.byId[id];
  if (!r) { main.innerHTML = '<p>Recipe not found.</p><a href="#recipes">Back</a>'; return; }
  const s = state.settings;
  const bad = disliked(r); const good = liked(r);
  const isDress = r.type === 'dressing';
  const f = isMainType(r) ? portionFactor(r.kcal, s) : null;
  const sug = r.type === 'side' && r.sideKind === 'salad' ? state.byId[r.dressing] : null;
  main.innerHTML = `
    <div class="page-head"><a class="link" href="#recipes">‹ Recipes</a>
      <div class="row gap-s"><button class="mini ${r.rating === 1 ? 'on' : ''}" data-rate="1">👍</button><button class="mini ${r.rating === -1 ? 'on bad' : ''}" data-rate="-1">👎</button></div></div>
    <h1>${esc(r.name)}</h1>
    <div class="meta">${esc(typeLabel(r))} · ${esc(r.cuisine || '—')}${r.time ? ` · ${r.time} min` : ''} · ${isDress ? `makes ${r.servings} tbsp · keeps ${r.keepsDays || 7} days` : `makes ${r.servings} servings`}</div>
    ${bad.length ? `<p class="warn">Contains ${esc(bad.join(', '))} (on your dislike list). It won't be auto-planned.</p>` : ''}
    ${good.length ? `<p class="ok">Has ${esc(good.join(', '))}, which you like.</p>` : ''}
    ${r.rating === -1 ? '<p class="warn">You gave this a 👎, so it won\'t be auto-planned. You can still choose it yourself.</p>' : ''}
    <div class="card nutrition">
      <div><b>${n0(r.kcal)}</b><span>kcal</span></div><div><b>${r.protein ?? '—'}</b><span>protein g</span></div>
      <div><b>${r.carbs ?? '—'}</b><span>carbs g</span></div><div><b>${r.fat ?? '—'}</b><span>fat g</span></div></div>
    <p class="hint">Per ${isDress ? 'tablespoon' : 'serving'}${r.kcalAuto ? ' (estimated from ingredients)' : ''}.
      ${r.type === 'main' ? `Served with ${(r.sideKinds?.length ? r.sideKinds : ['starch', 'veg']).map(k => SIDE_KINDS[k]).join(' + ')} sides on the plan; your plate size is set from the total.` : ''}
      ${r.type === 'meal' && f ? `On the plan your portion is about ${f}× = ${n0(r.kcal * f)} kcal per meal.` : ''}</p>
    ${sug ? `<p>Suggested dressing: <a href="#recipe/${encodeURIComponent(sug.id)}">${esc(sug.name)}</a>, ${sideTbsp(r)} tbsp per serving.</p>` : ''}
    <div class="row gap-s wrap">${isMainType(r) ? '<button class="btn primary" id="addweek">Add to this week</button>' : ''}
      <a class="btn" href="#edit/${encodeURIComponent(r.id)}">Edit</a><button class="btn danger ghost" id="del">Delete</button></div>
    <h2>Ingredients</h2><ul class="ing">${r.ingredients.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
    <h2>Steps</h2><ol class="steps">${r.steps.map(i => `<li>${esc(i)}</li>`).join('')}</ol>
    ${r.notes ? `<h2>Notes</h2><p>${esc(r.notes)}</p>` : ''}
    ${r.source ? `<p class="small muted">Source: <a href="${esc(r.source)}" target="_blank" rel="noopener">${esc(r.source)}</a></p>` : ''}`;
  $$('[data-rate]', main).forEach(b => b.addEventListener('click', async () => {
    const v = +b.dataset.rate; await saveRecipe({ ...r, rating: r.rating === v ? 0 : v }); viewRecipe(main, id);
  }));
  $('#del', main).addEventListener('click', async () => {
    if (!confirm(`Delete "${r.name}"? This can't be undone.`)) return;
    await deleteRecipe(id); toast('Recipe deleted'); go('recipes');
  });
  $('#addweek', main)?.addEventListener('click', async () => {
    const plan = await getPlan(state.week);
    const prev = await getPlan(addDays(state.week, -7));
    openModal(`<h2>Add to which dinner?</h2><p class="small muted">Week of ${fmtDate(state.week)}</p>
      <div class="pick-list">${plan.days.map((d, i) => `<button class="pick" data-i="${i}"><span class="name">${dayName(state.week, i)} ${fmtDate(addDays(state.week, i))}</span>
        <span class="meta">${d.main ? 'replaces ' + esc(state.byId[d.main]?.name || '') : 'empty'}</span></button>`).join('')}</div>
      <div class="row end"><button class="btn ghost" id="mc">Cancel</button></div>`, root => {
      $('#mc', root).addEventListener('click', closeModal);
      $('.pick-list', root).addEventListener('click', async e => {
        const b = e.target.closest('.pick'); if (!b) return;
        const days = plan.days.slice();
        days[+b.dataset.i] = { ...buildPlate(ctxFor(prev), r, new Set(days.flatMap(d => d.sides || []))), locked: true };
        await savePlan({ ...plan, days }); closeModal(); toast('Added to plan');
      });
    });
  });
}

function viewEdit(main, id) {
  const isNew = id === 'new';
  const blank = { name: '', type: 'meal', cuisine: '', servings: 4, time: null, tags: [], ingredients: [], steps: [], kcal: null, source: '', notes: '' };
  const r = isNew ? (state.draft || blank) : state.byId[id];
  if (!r) { main.innerHTML = '<p>Recipe not found.</p>'; return; }
  const fromImport = isNew && !!state.draft;
  const type = r.type || 'meal';
  const dressOpts = active().filter(x => x.type === 'dressing');
  main.innerHTML = `
    <div class="page-head"><a class="link" href="${isNew ? '#recipes' : '#recipe/' + encodeURIComponent(id)}">‹ Cancel</a><h1>${isNew ? (fromImport ? 'Check imported recipe' : 'New recipe') : 'Edit recipe'}</h1></div>
    <form id="ef" class="form">
      <label>Name<input name="name" required value="${esc(r.name)}"></label>
      <div class="grid2">
        <label>Type<select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Cuisine<input name="cuisine" list="cuisine-list" value="${esc(r.cuisine)}" placeholder="e.g. Italian or Any"></label>
      </div>
      <p class="hint" id="type-hint"></p>
      <div data-for="main" class="sub"><span class="lbl">Sides it comes with</span>
        <div class="checks">${Object.entries(SIDE_KINDS).map(([k, v]) => `<label class="check"><input type="checkbox" name="sk" value="${k}" ${(r.sideKinds || ['starch', 'veg']).includes(k) ? 'checked' : ''}> ${v}</label>`).join('')}</div></div>
      <div data-for="side" class="sub grid2">
        <label>Kind of side<select name="sideKind">${Object.entries(SIDE_KINDS).map(([k, v]) => `<option value="${k}" ${k === r.sideKind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div data-for="salad" class="grid2" style="grid-column:1/-1">
          <label>Suggested dressing<select name="dressing"><option value="">None</option>${dressOpts.map(d => `<option value="${esc(d.id)}" ${d.id === r.dressing ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
          <label>Tbsp per serving<input name="dressingTbsp" type="number" step="0.5" min="0" value="${esc(r.dressingTbsp ?? 2)}"></label></div>
      </div>
      <div class="grid3">
        <label><span id="serv-lbl">Servings</span><input name="servings" type="number" min="1" max="200" value="${esc(r.servings || 4)}"></label>
        <label>Minutes<input name="time" type="number" min="0" value="${esc(r.time ?? '')}"></label>
        <label data-for="dressing">Keeps (days)<input name="keepsDays" type="number" min="1" max="60" value="${esc(r.keepsDays ?? 7)}"></label>
      </div>
      <datalist id="cuisine-list"><option>Any</option>${cuisines().map(c => `<option>${esc(c)}</option>`).join('')}</datalist>
      <label>Ingredients <span class="muted small">one per line, e.g. "1.5 lb chicken breast"</span>
        <textarea name="ingredients" rows="10">${esc(r.ingredients.join('\n'))}</textarea></label>
      <label>Steps <span class="muted small">one per line</span><textarea name="steps" rows="8">${esc(r.steps.join('\n'))}</textarea></label>
      <fieldset><legend>Nutrition per <span id="per-lbl">serving</span></legend>
        <div class="grid4">
          <label>kcal<input name="kcal" type="number" min="0" value="${esc(r.kcal ?? '')}"></label>
          <label>Protein g<input name="protein" type="number" min="0" value="${esc(r.protein ?? '')}"></label>
          <label>Carbs g<input name="carbs" type="number" min="0" value="${esc(r.carbs ?? '')}"></label>
          <label>Fat g<input name="fat" type="number" min="0" value="${esc(r.fat ?? '')}"></label></div>
        <label class="check"><input type="checkbox" name="kcalAuto" ${r.kcalAuto || (isNew && !r.kcal) ? 'checked' : ''}> Work it out from the ingredients</label>
        <button type="button" class="btn small" id="est">Estimate now</button><div id="est-out" class="small"></div>
      </fieldset>
      <label>Tags <span class="muted small">comma separated</span><input name="tags" value="${esc((r.tags || []).join(', '))}"></label>
      <label>Notes<textarea name="notes" rows="2">${esc(r.notes || '')}</textarea></label>
      <label>Source link<input name="source" type="url" value="${esc(r.source || '')}"></label>
      <button class="btn primary" type="submit">Save recipe</button>
    </form>`;
  const form = $('#ef', main);
  const HINTS = { meal: 'A complete dinner on its own, like chili or a stir-fry with rice. You can still add an optional side.', main: 'A main (usually a protein) that gets sides you can swap, like lemon chicken with potatoes and a salad.', side: 'A side dish. Salads use a make-ahead dressing added per serving.', dressing: 'A batch dressing you make ahead. "Makes" is how many tablespoons one batch gives; nutrition is per tablespoon.' };
  const syncType = () => {
    const t = form.type.value; const kind = form.sideKind.value;
    $$('[data-for]', form).forEach(el => {
      const f = el.dataset.for;
      el.hidden = !(f === t || (f === 'salad' && t === 'side' && kind === 'salad'));
    });
    $('#type-hint', main).textContent = HINTS[t];
    $('#serv-lbl', main).textContent = t === 'dressing' ? 'Makes (tbsp)' : 'Servings';
    $('#per-lbl', main).textContent = t === 'dressing' ? 'tablespoon' : 'serving';
  };
  form.type.addEventListener('change', syncType); form.sideKind.addEventListener('change', syncType); syncType();
  const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
  const runEstimate = () => {
    const est = estimateRecipe(lines(form.ingredients.value), +form.servings.value || 1);
    form.kcal.value = est.perServing.kcal; form.protein.value = est.perServing.protein; form.carbs.value = est.perServing.carbs; form.fat.value = est.perServing.fat;
    $('#est-out', main).innerHTML = est.unknown.length
      ? `<p class="warn">Couldn't count ${est.unknown.length} line(s), so the estimate may be low: ${est.unknown.map(esc).join('; ')}. Add an amount (e.g. "1 cup", "200 g") or type the calories yourself.</p>`
      : '<p class="ok">All ingredients counted.</p>';
  };
  $('#est', main).addEventListener('click', runEstimate);
  if (fromImport && !r.kcal) runEstimate();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const num = k => (fd.get(k) === '' || fd.get(k) == null ? null : +fd.get(k));
    const t = fd.get('type');
    let rec = {
      ...(isNew ? { id: uid(), created: Date.now(), rating: 0 } : r),
      name: fd.get('name').trim(), type: t,
      cuisine: fd.get('cuisine').trim() || guessCuisine(fd.get('name') + ' ' + fd.get('ingredients')) || (t === 'side' || t === 'dressing' ? 'Any' : 'Other'),
      servings: Math.max(1, +fd.get('servings') || 1), time: num('time'),
      ingredients: lines(fd.get('ingredients')), steps: lines(fd.get('steps')),
      tags: fd.get('tags').split(',').map(x => x.trim()).filter(Boolean),
      notes: fd.get('notes').trim(), source: fd.get('source').trim(),
      kcal: num('kcal'), protein: num('protein'), carbs: num('carbs'), fat: num('fat'), kcalAuto: fd.get('kcalAuto') === 'on',
      sideKinds: t === 'main' ? fd.getAll('sk') : undefined,
      sideKind: t === 'side' ? fd.get('sideKind') : undefined,
      dressing: t === 'side' && fd.get('sideKind') === 'salad' ? fd.get('dressing') || null : undefined,
      dressingTbsp: t === 'side' && fd.get('sideKind') === 'salad' ? num('dressingTbsp') ?? 2 : undefined,
      keepsDays: t === 'dressing' ? num('keepsDays') ?? 7 : undefined,
      userEdited: true, updated: Date.now(),
    };
    if (rec.kcalAuto || !rec.kcal) rec = withNutrition({ ...rec, kcalAuto: true });
    await saveRecipe(rec);
    state.draft = null; toast('Saved'); go('recipe/' + encodeURIComponent(rec.id));
  });
}

// ---------- Import ----------
function viewImport(main, preset) {
  const helper = state.settings.fetchHelper;
  main.innerHTML = `
    <div class="page-head"><a class="link" href="#recipes">‹ Recipes</a><h1>Import a recipe</h1></div>
    <div class="card">
      <label>Recipe web address<input id="iu" type="url" placeholder="https://…" value="${esc(preset || '')}"></label>
      <button class="btn primary" id="ig">Get recipe</button>
      <div id="istatus" class="small"></div>
      <p class="hint">${helper ? '✓ Fetch helper is set up, so most recipe sites will work.' : 'Most recipe sites block apps from reading them. Set up the free <b>fetch helper</b> in Settings to make links work.'}</p>
    </div>
    <div class="card">
      <p><b>Or copy and paste</b>: open the recipe in Chrome, select the ingredients and steps, copy, and paste here.</p>
      <textarea id="it" rows="9" placeholder="Paste recipe text (include the words Ingredients and Instructions if you can)"></textarea>
      <button class="btn" id="ip">Read pasted text</button>
    </div>
    <p class="hint">Tip: once the app is installed, use Chrome's <b>Share → Meal Planner</b> on a recipe page to jump straight here. Want ideas? <a href="#browse">Browse online recipes</a>.</p>`;
  const toEditor = draft => { state.draft = draft; go('edit/new'); };
  $('#ig', main).addEventListener('click', async () => {
    const url = $('#iu', main).value.trim();
    const st = $('#istatus', main);
    if (!/^https?:\/\//i.test(url)) { st.textContent = 'Enter a full link starting with https://'; return; }
    st.textContent = 'Fetching…';
    try { toEditor(await importFromURL(url, state.settings.fetchHelper)); }
    catch (err) { st.innerHTML = `<p class="warn">Couldn't read that page: ${esc(err.message)}. You can copy the recipe text and paste it below.</p>`; }
  });
  $('#ip', main).addEventListener('click', () => {
    const text = $('#it', main).value.trim();
    if (!text) { toast('Paste some text first'); return; }
    toEditor(parsePastedText(text, $('#iu', main).value.trim()));
  });
  if (preset && /^https?:\/\//i.test(preset)) $('#ig', main).click();
}

// ---------- Browse TheMealDB ----------
async function viewBrowse(main) {
  const b = state.browse || (state.browse = { area: '', items: null, areas: null });
  main.innerHTML = `
    <div class="page-head"><a class="link" href="#recipes">‹ Recipes</a><h1>Browse online</h1></div>
    <p class="hint">Recipes from TheMealDB, a free public recipe database. Desserts, fried and very rich dishes are filtered out. Calories are estimated, and every recipe assumes 4 servings. Tick the ones you want, then add them.</p>
    <div class="row gap"><select id="ba"><option value="">Loading cuisines…</option></select><button class="btn primary" id="bl">Load</button></div>
    <div id="bstatus" class="small muted"></div>
    <div id="blist"></div>`;
  const sel = $('#ba', main);
  try {
    const tok = state.rt;
    b.areas = b.areas || await listAreas();
    if (tok !== state.rt) return;
    sel.innerHTML = '<option value="">Choose a cuisine…</option>' + b.areas.map(a => `<option ${a === b.area ? 'selected' : ''}>${esc(a)}</option>`).join('');
  } catch { sel.innerHTML = '<option value="">Offline: connect to the internet to browse</option>'; }
  const have = new Set(state.recipes.map(r => r.mealdbId).filter(Boolean));
  const drawList = () => {
    if (!b.items) return;
    const ok = b.items.filter(d => !unhealthyReason(d));
    const skipped = b.items.length - ok.length;
    $('#blist', main).innerHTML = `
      <p class="small">${ok.length} healthy-ish recipe(s)${skipped ? `, ${skipped} filtered out` : ''}.</p>
      <div class="pick-list tall">${ok.map((d, i) => {
        const bad = disliked(d);
        const already = have.has(d.mealdbId);
        return `<label class="pick row-check"><input type="checkbox" data-i="${b.items.indexOf(d)}" ${already || bad.length ? '' : 'checked'} ${already ? 'disabled' : ''}>
          <span><span class="name">${esc(d.name)}</span><span class="meta">${esc(TYPES[d.type])} · ${esc(d.cuisine)} · ~${n0(d.kcal)} kcal/serving${d.unknownCount ? ` · ${d.unknownCount} ingredient(s) not counted` : ''}${already ? ' · already added' : ''}</span>
          ${bad.length ? `<span class="badges"><span class="b bad">✕ ${esc(bad.join(', '))}</span></span>` : ''}</span></label>`;
      }).join('')}</div>
      ${ok.length ? '<button class="btn primary" id="badd">Add selected</button>' : ''}`;
    $('#badd', main)?.addEventListener('click', async () => {
      const picks = $$('input[data-i]:checked', main).map(x => b.items[+x.dataset.i]);
      for (const d of picks) {
        const { unknownCount, category, ...rec } = d;
        await saveRecipe({ ...rec, id: 'mdb-' + d.mealdbId, pack: 'mealdb', rating: 0, created: Date.now() });
      }
      toast(`Added ${picks.length} recipe(s)`); b.items = null; go('recipes');
    });
  };
  drawList();
  $('#bl', main).addEventListener('click', async () => {
    const area = sel.value; if (!area) return;
    b.area = area; $('#blist', main).innerHTML = '';
    const st = $('#bstatus', main);
    const tok = state.rt;
    try { b.items = await loadArea(area, (d, t) => { st.textContent = `Loading ${d} of ${t}…`; }); if (tok !== state.rt) return; st.textContent = ''; drawList(); }
    catch (err) { st.textContent = "Couldn't reach TheMealDB: " + err.message; }
  });
}

// ---------- Shopping ----------
async function viewShop(main) {
  const s = state.settings;
  const tok = state.rt;
  const plan = await getPlan(state.week);
  if (tok !== state.rt) return;
  const { items, dressings } = buildShoppingList(plan, state.byId, s);
  const extras = plan.extras || [];
  const checked = plan.checked || {};
  const groups = {};
  items.forEach(it => (groups[it.cat] ||= []).push(it));
  const left = items.filter(i => !checked[i.key]).length + extras.filter(e => !checked['x:' + e.id]).length;
  const sharedCount = items.filter(i => i.shared > 1 && ['Produce', 'Meat & Fish', 'Dairy & Eggs', 'Bakery'].includes(i.cat)).length;
  main.innerHTML = `
    ${weekHeader(state.week, 'Shopping list')}
    ${items.length ? `<div class="row between"><span class="muted small">${left} item(s) left · ${s.diners} at dinner + leftovers${sharedCount ? ` · ${sharedCount} fresh item(s) shared across meals` : ''}</span>
      <div class="row gap-s"><button class="btn small" id="share">Share</button><button class="btn small ghost" id="reset">Uncheck all</button></div></div>`
      : '<div class="empty-state"><p>Plan some dinners for this week and the list builds itself.</p><a class="btn primary" href="#plan">Go to plan</a></div>'}
    ${dressings.length ? `<h2>🫙 Make-ahead dressings</h2><ul class="shop">${dressings.map(d => `
      <li><label><input type="checkbox" data-made="${esc(d.recipe.id)}" ${d.made ? 'checked' : ''}><span class="what plain">Already have ${esc(d.recipe.name)} made</span></label>
      <div class="from small muted">Need ${d.tbsp} tbsp this week = ${d.batches} batch${d.batches > 1 ? 'es' : ''}. ${d.made ? 'Ingredients left off the list.' : 'Ingredients are included below.'}</div></li>`).join('')}</ul>` : ''}
    ${Object.entries(groups).map(([cat, list]) => `<h2>${esc(cat)}</h2><ul class="shop">${list.map(it => `
      <li class="${checked[it.key] ? 'done' : ''}"><label><input type="checkbox" data-k="${esc(it.key)}" ${checked[it.key] ? 'checked' : ''}>
        <span class="what">${esc(it.label)}${it.shared > 1 ? ` <span class="b share">${it.shared} meals</span>` : ''}</span><span class="amt">${esc(it.amount)}</span></label>
        <div class="from small muted">${it.packNote ? `<b>${esc(it.packNote)}</b> · ` : ''}${it.from.map(esc).join(' · ')}</div></li>`).join('')}</ul>`).join('')}
    <h2>Extras</h2>
    <ul class="shop">${extras.map(e => `<li class="${checked['x:' + e.id] ? 'done' : ''}"><label><input type="checkbox" data-k="x:${esc(e.id)}" ${checked['x:' + e.id] ? 'checked' : ''}><span class="what">${esc(e.label)}</span></label><button class="mini" data-rm="${esc(e.id)}">✕</button></li>`).join('')}</ul>
    <form id="addx" class="row gap-s"><input name="x" placeholder="Add item (breakfast, snacks…)" autocomplete="off"><button class="btn">Add</button></form>`;
  bindWeekNav(main, () => viewShop(main));
  $$('input[data-k]', main).forEach(cb => cb.addEventListener('change', async () => {
    const p = await getPlan(state.week);
    await savePlan({ ...p, checked: { ...(p.checked || {}), [cb.dataset.k]: cb.checked } });
    cb.closest('li').classList.toggle('done', cb.checked);
  }));
  $$('input[data-made]', main).forEach(cb => cb.addEventListener('change', async () => {
    const p = await getPlan(state.week);
    await savePlan({ ...p, made: { ...(p.made || {}), [cb.dataset.made]: cb.checked } }); viewShop(main);
  }));
  $('#addx', main).addEventListener('submit', async e => {
    e.preventDefault(); const v = e.target.x.value.trim(); if (!v) return;
    const p = await getPlan(state.week); await savePlan({ ...p, extras: [...(p.extras || []), { id: uid(), label: v }] }); viewShop(main);
  });
  $$('[data-rm]', main).forEach(b => b.addEventListener('click', async () => {
    const p = await getPlan(state.week); await savePlan({ ...p, extras: (p.extras || []).filter(x => x.id !== b.dataset.rm) }); viewShop(main);
  }));
  $('#reset', main)?.addEventListener('click', async () => { const p = await getPlan(state.week); await savePlan({ ...p, checked: {} }); viewShop(main); });
  $('#share', main)?.addEventListener('click', async () => {
    const ck = (await getPlan(state.week)).checked || {};
    const text = `Shopping – week of ${fmtDate(state.week)}\n` + Object.entries(groups).map(([cat, list]) =>
      `\n${cat}\n` + list.filter(i => !ck[i.key]).map(i => `- ${i.label}${i.amount ? ' — ' + i.amount : ''}`).join('\n')).join('\n') +
      (extras.length ? '\n\nExtras\n' + extras.filter(x => !ck['x:' + x.id]).map(x => '- ' + x.label).join('\n') : '');
    try { if (navigator.share) await navigator.share({ title: 'Shopping list', text }); else { await navigator.clipboard.writeText(text); toast('List copied'); } } catch { /* cancelled */ }
  });
}

// ---------- Settings ----------
function viewSettings(main) {
  const s = state.settings;
  const starter = active().filter(r => r.pack === 'starter').length;
  main.innerHTML = `
    <h1>Settings</h1>
    <form id="sf" class="form card">
      <h2>Calories</h2>
      <label>Daily calorie target <span class="muted small">(lunch + dinner)</span><input name="kcalTarget" type="number" min="800" max="5000" step="50" value="${s.kcalTarget}"></label>
      <label class="check"><input type="checkbox" name="autoPortion" ${s.autoPortion ? 'checked' : ''}> Resize my plate to hit the target</label>
      <div class="grid2">
        <label>Smallest portion<select name="portionMin">${[0.5, 0.75, 1].map(v => `<option ${v === s.portionMin ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Largest portion<select name="portionMax">${[1, 1.25, 1.5, 1.75, 2, 2.5].map(v => `<option ${v === s.portionMax ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <h2>Foods</h2>
      <label>Foods I dislike <span class="muted small">(never auto-planned; comma separated)</span><textarea name="dislikes" rows="2" placeholder="e.g. mushrooms, olives, eggplant">${esc(s.dislikes.join(', '))}</textarea></label>
      <label>Foods I like <span class="muted small">(planned more often)</span><textarea name="likes" rows="2" placeholder="e.g. salmon, chicken thighs, sweet potato">${esc(s.likes.join(', '))}</textarea></label>
      <h2>Shopping</h2>
      <label>Share ingredients across the week<select name="overlap">${[['off', 'Off: most variety'], ['some', 'Some: balanced'], ['strong', 'Strong: fewest items to buy']].map(([v, l]) => `<option value="${v}" ${v === s.overlap ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="hint">The planner prefers weeks that reuse fresh ingredients (e.g. one pack of chicken thighs for two meals) and use up whole packs. The same protein shows up at most twice a week.</p>
      <h2>Household</h2>
      <label>People at dinner <span class="muted small">(including you)</span><input name="diners" type="number" min="1" max="12" value="${s.diners}"></label>
      <label>Leftover lunch portions per dinner<input name="lunchPortions" type="number" min="0" max="12" value="${s.lunchPortions}"></label>
      <p class="hint">Calories are tracked for your plate. Everyone else gets a normal serving.</p>
      <label>Week starts on<select name="weekStartDay">${[1, 0, 6].map(d => `<option value="${d}" ${d === s.weekStartDay ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select></label>
      <h2>Generator uses these cuisines</h2>
      <p class="hint">Leave all unticked to use everything.</p>
      <div class="checks">${cuisines().map(c => `<label class="check"><input type="checkbox" name="gc" value="${esc(c)}" ${s.genCuisines.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
      <h2>Fetch helper (for importing links)</h2>
      <label>Helper address<input name="fetchHelper" type="url" placeholder="https://meal-fetch.yourname.workers.dev" value="${esc(s.fetchHelper)}"></label>
      <div class="row gap-s"><button type="button" class="btn small" id="th">Test helper</button><span id="thout" class="small"></span></div>
      <button class="btn primary" type="submit">Save settings</button>
    </form>
    <div class="card form">
      <h2>Your data</h2>
      <p class="hint">Everything is stored only on this device. Export a backup now and then, or to move to another phone or tablet.</p>
      <div class="row gap-s wrap"><button class="btn" id="exp">Export backup</button>
        <label class="btn">Import backup<input type="file" id="imp" accept="application/json,.json" hidden></label></div>
      <div class="row gap-s wrap">${starter ? `<button class="btn ghost danger" id="rmS">Remove ${starter} starter recipes</button>` : '<button class="btn ghost" id="addS">Add starter recipes</button>'}</div>
      <p class="small muted" id="storage"></p>
    </div>
    <p class="small muted center">Meal Planner · works offline · calorie figures are estimates</p>`;
  const words = v => v.split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
  $('#sf', main).addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    state.settings = {
      ...s,
      kcalTarget: Math.max(800, +f.kcalTarget.value || 2000), autoPortion: f.autoPortion.checked,
      portionMin: +f.portionMin.value, portionMax: Math.max(+f.portionMin.value, +f.portionMax.value),
      dislikes: words(f.dislikes.value), likes: words(f.likes.value), overlap: f.overlap.value,
      diners: Math.max(1, +f.diners.value || 1), lunchPortions: Math.max(0, +f.lunchPortions.value || 0),
      weekStartDay: +f.weekStartDay.value, genCuisines: $$('input[name=gc]:checked', f).map(x => x.value),
      fetchHelper: f.fetchHelper.value.trim(),
    };
    if (state.settings.weekStartDay !== s.weekStartDay) state.week = weekStartFor(new Date(), state.settings.weekStartDay);
    await saveSettings(); toast('Settings saved');
  });
  $('#th', main).addEventListener('click', async () => {
    const url = $('input[name=fetchHelper]', main).value.trim(); const out = $('#thout', main);
    if (!url) { out.textContent = 'Enter the helper address first.'; return; }
    out.textContent = 'Testing…';
    try { out.innerHTML = (await testHelper(url)) ? '<span class="ok">✓ Working</span>' : '<span class="warn">It answered, but not as expected</span>'; }
    catch { out.innerHTML = '<span class="warn">No answer. Check the address and that ALLOWED_ORIGIN matches this app.</span>'; }
  });
  $('#exp', main).addEventListener('click', async () => {
    const data = { app: 'meal-planner', version: 2, exported: new Date().toISOString(), settings: state.settings, recipes: await db.all('recipes'), plans: await db.all('plans') };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `meal-planner-backup-${ymd(new Date())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#imp', main).addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'meal-planner' || !Array.isArray(data.recipes) || (data.version || 1) < 2) throw new Error('not a v2 backup');
      if (!confirm(`Import ${data.recipes.length} recipes and ${data.plans?.length || 0} week plans? Recipes with the same id are replaced.`)) return;
      await db.putMany('recipes', data.recipes);
      if (Array.isArray(data.plans)) await db.putMany('plans', data.plans);
      if (data.settings) { state.settings = { ...DEFAULT_SETTINGS, ...data.settings }; await saveSettings(); }
      state.recipes = await db.all('recipes'); state.plans = {}; indexRecipes();
      if (!(await db.getKV('libraryRemoved', false))) await syncLibrary(true); // older backups bring back retired recipes
      toast('Backup imported'); viewSettings(main);
    } catch { toast("That file isn't a Meal Planner backup from this version"); }
  });
  $('#rmS', main)?.addEventListener('click', async () => {
    if (!confirm('Remove all built-in starter recipes? Your own, imported and edited recipes stay.')) return;
    for (const r of state.recipes.filter(x => x.pack === 'starter' && !x.userEdited)) await db.del('recipes', r.id);
    state.recipes = state.recipes.filter(x => x.pack !== 'starter' || x.userEdited); indexRecipes();
    await db.setKV('libraryRemoved', true); toast('Starter recipes removed'); viewSettings(main);
  });
  $('#addS', main)?.addEventListener('click', async () => { const n = await syncLibrary(true); toast(`Added ${n} recipes`); viewSettings(main); });
  navigator.storage?.estimate?.().then(est => { const el = $('#storage', main); if (el && est) el.textContent = `Using ${(est.usage / 1024 / 1024).toFixed(1)} MB of storage.`; });
}

// ---------- start ----------
async function init() {
  state.settings = { ...DEFAULT_SETTINGS, ...(await db.getKV('settings', {})) };
  state.recipes = await db.all('recipes');
  indexRecipes();
  await syncLibrary();
  state.week = weekStartFor(new Date(), state.settings.weekStartDay);
  requestPersistence();
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  const params = new URLSearchParams(location.search);
  const shared = params.get('url') || (params.get('text') || '').match(/https?:\/\/\S+/)?.[0];
  if (shared) { history.replaceState(null, '', location.pathname); location.hash = 'import/' + encodeURIComponent(shared); }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}
init().catch(err => { document.getElementById('main').innerHTML = `<p class="warn">The app couldn't start: ${esc(err.message)}</p>`; console.error(err); });
