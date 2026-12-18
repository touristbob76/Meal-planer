import { db, requestPersistence } from './db.js';
import { estimateRecipe } from './nutrition.js';
import { SAMPLE_RECIPES } from './samples.js';
import { importFromURL, parsePastedText, guessCuisine } from './importer.js';
import {
  DAY_NAMES, ymd, addDays, weekStartFor, fmtDate, parseYMD, emptyPlan, portionFactor,
  expandWeek, generateWeek, swapDay, buildShoppingList,
} from './planner.js';

const DEFAULT_SETTINGS = {
  kcalTarget: 2000, diners: 2, lunchPortions: 1, autoPortion: true,
  portionMin: 0.5, portionMax: 2, weekStartDay: 1, genCuisines: [],
};
const BASE_CUISINES = ['American', 'Italian', 'Mexican', 'Asian', 'Indian', 'Mediterranean', 'Middle Eastern', 'French', 'Other'];

const state = {
  recipes: [], byId: {}, settings: { ...DEFAULT_SETTINGS }, plans: {},
  week: null, q: '', cuisine: '', draft: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = n => Math.round(n || 0).toLocaleString();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const portionLabel = f => (f === 1 ? '1 portion' : `${f}× portion`);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}

function cuisines() {
  const set = new Set(BASE_CUISINES);
  state.recipes.forEach(r => r.cuisine && set.add(r.cuisine));
  return [...set];
}

// ---------- data ----------
function indexRecipes() {
  state.recipes.sort((a, b) => a.name.localeCompare(b.name));
  state.byId = Object.fromEntries(state.recipes.map(r => [r.id, r]));
}

function withNutrition(r) {
  const est = estimateRecipe(r.ingredients, r.servings);
  if (!r.kcal || r.kcalAuto) {
    return { ...r, kcal: est.perServing.kcal, protein: est.perServing.protein, carbs: est.perServing.carbs, fat: est.perServing.fat, kcalAuto: true };
  }
  return r;
}

async function saveRecipe(r) {
  await db.put('recipes', r);
  const i = state.recipes.findIndex(x => x.id === r.id);
  if (i >= 0) state.recipes[i] = r; else state.recipes.push(r);
  indexRecipes();
}

async function deleteRecipe(id) {
  await db.del('recipes', id);
  state.recipes = state.recipes.filter(r => r.id !== id);
  indexRecipes();
}

async function seedSamples() {
  const list = SAMPLE_RECIPES.map((s, i) => withNutrition({
    id: 'sample-' + (i + 1), servings: 4, source: '', notes: '', favorite: false, ...s, sample: true, kcalAuto: true, created: Date.now(),
  }));
  await db.putMany('recipes', list);
  for (const r of list) { const i = state.recipes.findIndex(x => x.id === r.id); if (i >= 0) state.recipes[i] = r; else state.recipes.push(r); }
  indexRecipes();
}

async function getPlan(weekStart) {
  if (!state.plans[weekStart]) state.plans[weekStart] = (await db.get('plans', weekStart)) || emptyPlan(weekStart);
  return state.plans[weekStart];
}
async function savePlan(plan) { state.plans[plan.weekStart] = plan; await db.put('plans', plan); }

async function saveSettings() { await db.setKV('settings', state.settings); }

// ---------- routing ----------
function route() {
  const h = location.hash.slice(1) || 'plan';
  const [view, arg] = h.split('/');
  $$('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === ({ recipe: 'recipes', edit: 'recipes', import: 'recipes' }[view] || view)));
  const main = $('#main');
  main.scrollTop = 0; window.scrollTo(0, 0);
  const views = { plan: viewPlan, recipes: viewRecipes, recipe: viewRecipe, edit: viewEdit, import: viewImport, shop: viewShop, settings: viewSettings };
  (views[view] || viewPlan)(main, arg ? decodeURIComponent(arg) : null);
}
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };

// ---------- modal ----------
function openModal(html, onMount) {
  const dlg = $('#modal');
  $('#modal-body').innerHTML = html;
  dlg.showModal();
  onMount?.($('#modal-body'));
}
function closeModal() { $('#modal').close(); }

function pickRecipe(title, onPick) {
  const s = state.settings;
  openModal(`
    <h2>${esc(title)}</h2>
    <div class="row gap"><input id="pk-q" type="search" placeholder="Search recipes" autocomplete="off">
      <select id="pk-c"><option value="">All cuisines</option>${cuisines().map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <div id="pk-list" class="pick-list"></div>
    <div class="row end"><button class="btn ghost" id="pk-cancel">Cancel</button></div>`, root => {
    const draw = () => {
      const q = $('#pk-q', root).value.toLowerCase(); const c = $('#pk-c', root).value;
      const ideal = s.kcalTarget / 2;
      const list = state.recipes
        .filter(r => (!c || r.cuisine === c) && (!q || (r.name + ' ' + (r.tags || []).join(' ') + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q)))
        .sort((a, b) => (b.favorite - a.favorite) || Math.abs(a.kcal * portionFactor(a, s) - ideal) - Math.abs(b.kcal * portionFactor(b, s) - ideal));
      $('#pk-list', root).innerHTML = list.length ? list.map(r => {
        const f = portionFactor(r, s);
        return `<button class="pick" data-id="${esc(r.id)}"><span class="name">${r.favorite ? '★ ' : ''}${esc(r.name)}</span>
          <span class="meta">${esc(r.cuisine || '—')} · ${n0(r.kcal)} kcal/serving${f !== 1 ? ` · you: ${f}× = ${n0(r.kcal * f)}` : ''}</span></button>`;
      }).join('') : '<p class="muted">No recipes match.</p>';
    };
    draw();
    $('#pk-q', root).addEventListener('input', draw);
    $('#pk-c', root).addEventListener('change', draw);
    $('#pk-list', root).addEventListener('click', e => { const b = e.target.closest('.pick'); if (b) { closeModal(); onPick(b.dataset.id); } });
    $('#pk-cancel', root).addEventListener('click', closeModal);
  });
}

// ---------- Plan ----------
function weekHeader(ws, label) {
  const we = addDays(ws, 6);
  const thisWeek = weekStartFor(new Date(), state.settings.weekStartDay);
  return `<div class="week-nav">
    <button class="icon-btn" data-wk="-7" aria-label="Previous week">‹</button>
    <div class="week-title"><div class="small muted">${esc(label)}</div><b>${fmtDate(ws)} – ${fmtDate(we)}</b>
      ${ws !== thisWeek ? '<button class="link" data-wk="today">Back to this week</button>' : '<div class="small muted">This week</div>'}</div>
    <button class="icon-btn" data-wk="7" aria-label="Next week">›</button></div>`;
}
function bindWeekNav(root, rerender) {
  $$('[data-wk]', root).forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.wk;
    state.week = v === 'today' ? weekStartFor(new Date(), state.settings.weekStartDay) : addDays(state.week, +v);
    rerender();
  }));
}

async function viewPlan(main) {
  const s = state.settings;
  const plan = await getPlan(state.week);
  const prev = await getPlan(addDays(state.week, -7));
  const rows = expandWeek(plan, prev, state.byId, s);
  const planned = rows.filter(r => r.dinner).length;
  const fullDays = rows.filter(r => r.dinner && r.lunch);
  const avg = fullDays.length ? fullDays.reduce((a, r) => a + r.totalKcal, 0) / fullDays.length : 0;
  main.innerHTML = `
    ${weekHeader(state.week, 'Meal plan')}
    <div class="card summary">
      <div><div class="big">${planned}/7</div><div class="small muted">dinners planned</div></div>
      <div><div class="big">${avg ? n0(avg) : '—'}</div><div class="small muted">avg kcal/day (target ${n0(s.kcalTarget)})</div></div>
      <div class="col gap-s">
        <button class="btn primary" id="gen">${planned ? 'Fill / regenerate' : 'Generate week'}</button>
        <button class="btn ghost small" id="clear">Clear unlocked</button>
      </div>
    </div>
    <p class="hint">Each dinner makes extra so you take one portion for lunch the next day. Lock 🔒 meals you want to keep, then regenerate the rest.</p>
    <div class="days">${rows.map(r => dayCard(r, s)).join('')}</div>`;
  bindWeekNav(main, () => viewPlan(main));

  $('#gen', main).addEventListener('click', async () => {
    if (!state.recipes.length) { toast('Add some recipes first'); return; }
    const recent = new Set(prev.days.map(d => d.dinner).filter(Boolean));
    await savePlan(generateWeek(plan, state.recipes, s, recent));
    toast('Week generated'); viewPlan(main);
  });
  $('#clear', main).addEventListener('click', async () => {
    await savePlan({ ...plan, days: plan.days.map(d => (d.locked ? d : { ...d, dinner: null })) });
    viewPlan(main);
  });
  main.querySelector('.days').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = +b.dataset.day; const act = b.dataset.act;
    const days = plan.days.map(d => ({ ...d }));
    if (act === 'open') return go('recipe/' + encodeURIComponent(b.dataset.id));
    if (act === 'lock') { days[i].locked = !days[i].locked; await savePlan({ ...plan, days }); return viewPlan(main); }
    if (act === 'remove') { days[i] = { dinner: null, locked: false }; await savePlan({ ...plan, days }); return viewPlan(main); }
    if (act === 'swap') { await savePlan(swapDay(plan, i, state.recipes, s)); return viewPlan(main); }
    if (act === 'pick') {
      return pickRecipe(`Dinner for ${DAY_NAMES[parseYMD(addDays(state.week, i)).getDay()]}`, async id => {
        days[i] = { dinner: id, locked: true }; await savePlan({ ...plan, days }); viewPlan(main);
      });
    }
    if (act === 'pick-lunch') {
      return pickRecipe('Lunch for the first day', async id => { await savePlan({ ...plan, firstLunch: id }); viewPlan(main); });
    }
    if (act === 'clear-lunch') { await savePlan({ ...plan, firstLunch: null }); return viewPlan(main); }
  });
}

function dayCard(r, s) {
  const dname = DAY_NAMES[parseYMD(r.date).getDay()];
  const isToday = r.date === ymd(new Date());
  const pct = Math.min(130, (r.totalKcal / s.kcalTarget) * 100);
  const diff = r.totalKcal - s.kcalTarget;
  const status = !r.totalKcal ? '' : Math.abs(diff) <= s.kcalTarget * 0.08 ? 'ok' : diff > 0 ? 'over' : 'under';
  const lunch = r.lunch
    ? `<div class="meal lunch"><span class="tag">Lunch</span>
        <button class="meal-name link" data-act="open" data-id="${esc(r.lunch.id)}" data-day="${r.i}">${esc(r.lunch.name)}</button>
        <span class="meta">${r.lunchSource === 'leftover' ? 'leftovers' : 'picked'} · ${portionLabel(r.lunchFactor)} · ${n0(r.lunchKcal)} kcal</span>
        ${r.i === 0 && r.lunchSource === 'picked' ? `<button class="mini" data-act="clear-lunch" data-day="0" aria-label="Remove lunch">✕</button>` : ''}</div>`
    : `<div class="meal lunch empty"><span class="tag">Lunch</span>
        ${r.i === 0 ? `<button class="link" data-act="pick-lunch" data-day="0">+ Pick a lunch</button>` : `<span class="muted">Plan yesterday's dinner for leftovers</span>`}</div>`;
  const dinner = r.dinner
    ? `<div class="meal dinner"><span class="tag">Dinner</span>
        <button class="meal-name link" data-act="open" data-id="${esc(r.dinner.id)}" data-day="${r.i}">${esc(r.dinner.name)}</button>
        <span class="meta">${esc(r.dinner.cuisine || '')} · ${portionLabel(r.dinnerFactor)} · ${n0(r.dinnerKcal)} kcal${s.diners > 1 ? ` · cook for ${s.diners} + lunch` : ''}</span>
        <div class="actions">
          <button class="mini ${r.locked ? 'on' : ''}" data-act="lock" data-day="${r.i}" aria-label="Lock">${r.locked ? '🔒 Locked' : '🔓 Lock'}</button>
          <button class="mini" data-act="swap" data-day="${r.i}">↻ Swap</button>
          <button class="mini" data-act="pick" data-day="${r.i}">Choose…</button>
          <button class="mini" data-act="remove" data-day="${r.i}" aria-label="Remove">✕</button>
        </div></div>`
    : `<div class="meal dinner empty"><span class="tag">Dinner</span><button class="btn small" data-act="pick" data-day="${r.i}">+ Choose dinner</button></div>`;
  return `<div class="card day ${isToday ? 'today' : ''}">
    <div class="day-head"><b>${dname}</b> <span class="muted">${fmtDate(r.date)}</span>${isToday ? ' <span class="pill">Today</span>' : ''}
      <span class="kcal ${status}">${r.totalKcal ? `${n0(r.totalKcal)} / ${n0(s.kcalTarget)} kcal` : ''}</span></div>
    ${r.totalKcal ? `<div class="bar"><span class="${status}" style="width:${pct / 1.3}%"></span><i style="left:${100 / 1.3}%"></i></div>` : ''}
    ${lunch}${dinner}</div>`;
}

// ---------- Recipes ----------
function viewRecipes(main) {
  const cs = cuisines().filter(c => state.recipes.some(r => r.cuisine === c));
  main.innerHTML = `
    <div class="page-head"><h1>Recipes <span class="muted small">${state.recipes.length}</span></h1>
      <div class="row gap-s"><a class="btn" href="#import">Import</a><a class="btn primary" href="#edit/new">+ Add</a></div></div>
    <input id="rq" type="search" placeholder="Search name, ingredient or tag" value="${esc(state.q)}" autocomplete="off">
    <div class="chips"><button class="chip ${!state.cuisine ? 'on' : ''}" data-c="">All</button>
      <button class="chip ${state.cuisine === '★' ? 'on' : ''}" data-c="★">★ Favorites</button>
      ${cs.map(c => `<button class="chip ${state.cuisine === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div id="rlist" class="recipe-list"></div>`;
  const draw = () => {
    const q = state.q.toLowerCase();
    const list = state.recipes.filter(r =>
      (!state.cuisine || (state.cuisine === '★' ? r.favorite : r.cuisine === state.cuisine)) &&
      (!q || (r.name + ' ' + (r.tags || []).join(' ') + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q)));
    $('#rlist', main).innerHTML = list.length ? list.map(r => `
      <a class="card recipe-row" href="#recipe/${encodeURIComponent(r.id)}">
        <div class="name">${r.favorite ? '<span class="star">★</span> ' : ''}${esc(r.name)}</div>
        <div class="meta">${esc(r.cuisine || 'No cuisine')} · ${n0(r.kcal)} kcal/serving${r.protein ? ` · ${r.protein} g protein` : ''}${r.time ? ` · ${r.time} min` : ''}${r.sample ? ' · <span class="muted">sample</span>' : ''}</div>
      </a>`).join('') : `<div class="empty-state"><p>No recipes yet.</p><p><a class="btn primary" href="#edit/new">Add your first recipe</a> <a class="btn" href="#import">Import from a link</a></p></div>`;
  };
  draw();
  $('#rq', main).addEventListener('input', e => { state.q = e.target.value; draw(); });
  $$('.chip', main).forEach(c => c.addEventListener('click', () => { state.cuisine = c.dataset.c; viewRecipes(main); }));
}

function viewRecipe(main, id) {
  const r = state.byId[id];
  if (!r) { main.innerHTML = '<p>Recipe not found.</p><a href="#recipes">Back</a>'; return; }
  const s = state.settings;
  const f = portionFactor(r, s);
  main.innerHTML = `
    <div class="page-head"><a class="link" href="#recipes">‹ Recipes</a>
      <button class="icon-btn star-btn ${r.favorite ? 'on' : ''}" id="fav" aria-label="Favorite">${r.favorite ? '★' : '☆'}</button></div>
    <h1>${esc(r.name)}</h1>
    <div class="meta">${esc(r.cuisine || 'No cuisine')}${r.time ? ` · ${r.time} min` : ''} · makes ${r.servings} servings${(r.tags || []).length ? ' · ' + r.tags.map(esc).join(', ') : ''}</div>
    <div class="card nutrition">
      <div><b>${n0(r.kcal)}</b><span>kcal</span></div><div><b>${r.protein ?? '—'}</b><span>protein g</span></div>
      <div><b>${r.carbs ?? '—'}</b><span>carbs g</span></div><div><b>${r.fat ?? '—'}</b><span>fat g</span></div>
    </div>
    <p class="hint">Per serving${r.kcalAuto ? ' (estimated from ingredients)' : ''}. Your portion on the plan: <b>${f}×</b> = ${n0(r.kcal * f)} kcal per meal.</p>
    <div class="row gap-s wrap"><button class="btn primary" id="addweek">Add to this week</button><a class="btn" href="#edit/${encodeURIComponent(r.id)}">Edit</a><button class="btn danger ghost" id="del">Delete</button></div>
    <h2>Ingredients</h2><ul class="ing">${r.ingredients.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
    <h2>Steps</h2><ol class="steps">${r.steps.map(i => `<li>${esc(i)}</li>`).join('')}</ol>
    ${r.notes ? `<h2>Notes</h2><p>${esc(r.notes)}</p>` : ''}
    ${r.source ? `<p class="small muted">Source: <a href="${esc(r.source)}" target="_blank" rel="noopener">${esc(r.source)}</a></p>` : ''}`;
  $('#fav', main).addEventListener('click', async () => { await saveRecipe({ ...r, favorite: !r.favorite }); viewRecipe(main, id); });
  $('#del', main).addEventListener('click', async () => {
    if (!confirm(`Delete "${r.name}"? This can't be undone.`)) return;
    await deleteRecipe(id); toast('Recipe deleted'); go('recipes');
  });
  $('#addweek', main).addEventListener('click', async () => {
    const plan = await getPlan(state.week);
    openModal(`<h2>Add to which dinner?</h2><p class="small muted">Week of ${fmtDate(state.week)}</p>
      <div class="pick-list">${plan.days.map((d, i) => {
        const date = addDays(state.week, i);
        return `<button class="pick" data-i="${i}"><span class="name">${DAY_NAMES[parseYMD(date).getDay()]} ${fmtDate(date)}</span><span class="meta">${d.dinner ? 'replaces ' + esc(state.byId[d.dinner]?.name || '') : 'empty'}</span></button>`;
      }).join('')}</div><div class="row end"><button class="btn ghost" id="mc">Cancel</button></div>`, root => {
      $('#mc', root).addEventListener('click', closeModal);
      $('.pick-list', root).addEventListener('click', async e => {
        const b = e.target.closest('.pick'); if (!b) return;
        const days = plan.days.map(d => ({ ...d })); days[+b.dataset.i] = { dinner: id, locked: true };
        await savePlan({ ...plan, days }); closeModal(); toast('Added to plan');
      });
    });
  });
}

function viewEdit(main, id) {
  const isNew = id === 'new';
  const r = isNew ? (state.draft || { name: '', cuisine: '', servings: 4, time: null, tags: [], ingredients: [], steps: [], kcal: null, source: '', notes: '' }) : state.byId[id];
  if (!r) { main.innerHTML = '<p>Recipe not found.</p>'; return; }
  const fromImport = isNew && !!state.draft;
  main.innerHTML = `
    <div class="page-head"><a class="link" href="${isNew ? '#recipes' : '#recipe/' + encodeURIComponent(id)}">‹ Cancel</a><h1>${isNew ? (fromImport ? 'Check imported recipe' : 'New recipe') : 'Edit recipe'}</h1></div>
    <form id="ef" class="form">
      <label>Name<input name="name" required value="${esc(r.name)}"></label>
      <div class="grid3">
        <label>Cuisine<input name="cuisine" list="cuisine-list" value="${esc(r.cuisine)}" placeholder="e.g. Italian"></label>
        <label>Servings<input name="servings" type="number" min="1" max="50" value="${esc(r.servings || 4)}"></label>
        <label>Minutes<input name="time" type="number" min="0" value="${esc(r.time ?? '')}"></label>
      </div>
      <datalist id="cuisine-list">${cuisines().map(c => `<option>${esc(c)}</option>`).join('')}</datalist>
      <label>Ingredients <span class="muted small">one per line, e.g. "1.5 lb chicken breast"</span>
        <textarea name="ingredients" rows="10">${esc(r.ingredients.join('\n'))}</textarea></label>
      <label>Steps <span class="muted small">one per line</span><textarea name="steps" rows="8">${esc(r.steps.join('\n'))}</textarea></label>
      <fieldset><legend>Nutrition per serving</legend>
        <div class="grid4">
          <label>kcal<input name="kcal" type="number" min="0" value="${esc(r.kcal ?? '')}"></label>
          <label>Protein g<input name="protein" type="number" min="0" value="${esc(r.protein ?? '')}"></label>
          <label>Carbs g<input name="carbs" type="number" min="0" value="${esc(r.carbs ?? '')}"></label>
          <label>Fat g<input name="fat" type="number" min="0" value="${esc(r.fat ?? '')}"></label>
        </div>
        <label class="check"><input type="checkbox" name="kcalAuto" ${r.kcalAuto || (isNew && !r.kcal) ? 'checked' : ''}> Work it out from the ingredients (updates when you change them)</label>
        <button type="button" class="btn small" id="est">Estimate now</button>
        <div id="est-out" class="small"></div>
      </fieldset>
      <label>Tags <span class="muted small">comma separated</span><input name="tags" value="${esc((r.tags || []).join(', '))}"></label>
      <label>Notes<textarea name="notes" rows="2">${esc(r.notes || '')}</textarea></label>
      <label>Source link<input name="source" type="url" value="${esc(r.source || '')}"></label>
      <div class="row gap-s"><button class="btn primary" type="submit">Save recipe</button></div>
    </form>`;
  const form = $('#ef', main);
  const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
  const runEstimate = () => {
    const est = estimateRecipe(lines(form.ingredients.value), +form.servings.value || 1);
    form.kcal.value = est.perServing.kcal; form.protein.value = est.perServing.protein;
    form.carbs.value = est.perServing.carbs; form.fat.value = est.perServing.fat;
    $('#est-out', main).innerHTML = est.unknown.length
      ? `<p class="warn">Couldn't count ${est.unknown.length} line(s), so the estimate may be low: ${est.unknown.map(esc).join('; ')}. Add an amount (e.g. "1 cup", "200 g") or type the calories yourself.</p>`
      : '<p class="ok">All ingredients counted.</p>';
  };
  $('#est', main).addEventListener('click', runEstimate);
  if (fromImport && !r.kcal) runEstimate();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const num = k => (fd.get(k) === '' ? null : +fd.get(k));
    let rec = {
      ...(isNew ? { id: uid(), created: Date.now(), favorite: false } : r),
      name: fd.get('name').trim(),
      cuisine: fd.get('cuisine').trim() || guessCuisine(fd.get('name') + ' ' + fd.get('ingredients')) || 'Other',
      servings: Math.max(1, +fd.get('servings') || 1),
      time: num('time'),
      ingredients: lines(fd.get('ingredients')),
      steps: lines(fd.get('steps')),
      tags: fd.get('tags').split(',').map(t => t.trim()).filter(Boolean),
      notes: fd.get('notes').trim(),
      source: fd.get('source').trim(),
      kcal: num('kcal'), protein: num('protein'), carbs: num('carbs'), fat: num('fat'),
      kcalAuto: fd.get('kcalAuto') === 'on',
      sample: isNew ? false : r.sample,
      updated: Date.now(),
    };
    if (rec.kcalAuto || !rec.kcal) rec = withNutrition({ ...rec, kcalAuto: true });
    await saveRecipe(rec);
    state.draft = null;
    toast('Saved');
    go('recipe/' + encodeURIComponent(rec.id));
  });
}

// ---------- Import ----------
function viewImport(main, preset) {
  main.innerHTML = `
    <div class="page-head"><a class="link" href="#recipes">‹ Recipes</a><h1>Import a recipe</h1></div>
    <div class="card">
      <label>Recipe web address<input id="iu" type="url" placeholder="https://…" value="${esc(preset || '')}"></label>
      <button class="btn primary" id="ig">Get recipe</button>
      <div id="istatus" class="small"></div>
    </div>
    <div class="card">
      <p><b>If the link doesn't work</b>: many sites block other apps from reading them. Open the recipe in Chrome, select the ingredients and steps, copy, and paste here.</p>
      <textarea id="it" rows="10" placeholder="Paste recipe text here (include the word Ingredients and Instructions if you can)"></textarea>
      <button class="btn" id="ip">Read pasted text</button>
    </div>
    <p class="hint">Tip: once the app is installed, use Chrome's <b>Share → Meal Planner</b> on any recipe page to jump straight here.</p>`;
  const toEditor = draft => { state.draft = draft; go('edit/new'); };
  $('#ig', main).addEventListener('click', async () => {
    const url = $('#iu', main).value.trim();
    if (!/^https?:\/\//i.test(url)) { $('#istatus', main).textContent = 'Enter a full link starting with https://'; return; }
    $('#istatus', main).textContent = 'Fetching…';
    try { toEditor(await importFromURL(url)); }
    catch (err) {
      $('#istatus', main).innerHTML = `<p class="warn">Couldn't read that page directly (${esc(err.message || 'blocked by the site')}). Copy the recipe text from the page and paste it below.</p>`;
    }
  });
  $('#ip', main).addEventListener('click', () => {
    const text = $('#it', main).value.trim();
    if (!text) { toast('Paste some text first'); return; }
    toEditor(parsePastedText(text, $('#iu', main).value.trim()));
  });
  if (preset && /^https?:\/\//i.test(preset)) $('#ig', main).click();
}

// ---------- Shopping ----------
async function viewShop(main) {
  const plan = await getPlan(state.week);
  const items = buildShoppingList(plan, state.byId, state.settings);
  const extras = plan.extras || [];
  const checked = plan.checked || {};
  const groups = {};
  items.forEach(it => (groups[it.cat] ||= []).push(it));
  const left = items.filter(i => !checked[i.key]).length + extras.filter(e => !checked['x:' + e.id]).length;
  main.innerHTML = `
    ${weekHeader(state.week, 'Shopping list')}
    ${items.length ? `<div class="row between"><span class="muted small">${left} item(s) left · amounts include leftovers and ${state.settings.diners} at dinner</span>
      <div class="row gap-s"><button class="btn small" id="share">Share</button><button class="btn small ghost" id="reset">Uncheck all</button></div></div>` : ''}
    ${!items.length ? '<div class="empty-state"><p>Plan some dinners for this week and the list builds itself.</p><a class="btn primary" href="#plan">Go to plan</a></div>' : ''}
    ${Object.entries(groups).map(([cat, list]) => `<h2>${esc(cat)}</h2><ul class="shop">${list.map(it => `
      <li class="${checked[it.key] ? 'done' : ''}"><label><input type="checkbox" data-k="${esc(it.key)}" ${checked[it.key] ? 'checked' : ''}>
        <span class="what">${esc(it.label)}</span><span class="amt">${esc(it.amount)}</span></label>
        <div class="from small muted">${it.from.map(esc).join(' · ')}</div></li>`).join('')}</ul>`).join('')}
    <h2>Extras</h2>
    <ul class="shop">${extras.map(e => `<li class="${checked['x:' + e.id] ? 'done' : ''}"><label><input type="checkbox" data-k="x:${esc(e.id)}" ${checked['x:' + e.id] ? 'checked' : ''}><span class="what">${esc(e.label)}</span></label><button class="mini" data-rm="${esc(e.id)}">✕</button></li>`).join('')}</ul>
    <form id="addx" class="row gap-s"><input name="x" placeholder="Add item (breakfast, snacks…)" autocomplete="off"><button class="btn">Add</button></form>`;
  bindWeekNav(main, () => viewShop(main));
  $$('input[data-k]', main).forEach(cb => cb.addEventListener('change', async () => {
    const p = await getPlan(state.week);
    await savePlan({ ...p, checked: { ...(p.checked || {}), [cb.dataset.k]: cb.checked } });
    cb.closest('li').classList.toggle('done', cb.checked);
  }));
  $('#addx', main).addEventListener('submit', async e => {
    e.preventDefault(); const v = e.target.x.value.trim(); if (!v) return;
    const p = await getPlan(state.week);
    await savePlan({ ...p, extras: [...(p.extras || []), { id: uid(), label: v }] }); viewShop(main);
  });
  $$('[data-rm]', main).forEach(b => b.addEventListener('click', async () => {
    const p = await getPlan(state.week);
    await savePlan({ ...p, extras: (p.extras || []).filter(x => x.id !== b.dataset.rm) }); viewShop(main);
  }));
  $('#reset', main)?.addEventListener('click', async () => { await savePlan({ ...plan, checked: {} }); viewShop(main); });
  $('#share', main)?.addEventListener('click', async () => {
    const p = await getPlan(state.week);
    const ck = p.checked || {};
    const text = `Shopping – week of ${fmtDate(state.week)}\n` + Object.entries(groups).map(([cat, list]) =>
      `\n${cat}\n` + list.filter(i => !ck[i.key]).map(i => `- ${i.label}${i.amount ? ' — ' + i.amount : ''}`).join('\n')).join('\n') +
      (extras.length ? '\n\nExtras\n' + extras.filter(x => !ck['x:' + x.id]).map(x => '- ' + x.label).join('\n') : '');
    try {
      if (navigator.share) await navigator.share({ title: 'Shopping list', text });
      else { await navigator.clipboard.writeText(text); toast('List copied'); }
    } catch { /* user cancelled */ }
  });
}

// ---------- Settings ----------
function viewSettings(main) {
  const s = state.settings;
  const samples = state.recipes.filter(r => r.sample).length;
  main.innerHTML = `
    <h1>Settings</h1>
    <form id="sf" class="form card">
      <h2>Calories</h2>
      <label>Daily calorie target <span class="muted small">(lunch + dinner)</span><input name="kcalTarget" type="number" min="800" max="5000" step="50" value="${s.kcalTarget}"></label>
      <label class="check"><input type="checkbox" name="autoPortion" ${s.autoPortion ? 'checked' : ''}> Resize my portions to hit the target</label>
      <div class="grid2">
        <label>Smallest portion<select name="portionMin">${[0.5, 0.75, 1].map(v => `<option ${v === s.portionMin ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Largest portion<select name="portionMax">${[1, 1.25, 1.5, 1.75, 2, 2.5].map(v => `<option ${v === s.portionMax ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <h2>Household</h2>
      <label>People at dinner <span class="muted small">(including you)</span><input name="diners" type="number" min="1" max="12" value="${s.diners}"></label>
      <label>Leftover lunch portions per dinner<input name="lunchPortions" type="number" min="0" max="12" value="${s.lunchPortions}"></label>
      <p class="hint">Calorie tracking is for your plate. Everyone else's portion is a normal serving.</p>
      <label>Week starts on<select name="weekStartDay">${[1, 0, 6].map(d => `<option value="${d}" ${d === s.weekStartDay ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select></label>
      <h2>Generator uses these cuisines</h2>
      <p class="hint">Leave all unticked to use everything.</p>
      <div class="checks">${cuisines().map(c => `<label class="check"><input type="checkbox" name="gc" value="${esc(c)}" ${s.genCuisines.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
      <button class="btn primary" type="submit">Save settings</button>
    </form>
    <div class="card form">
      <h2>Your data</h2>
      <p class="hint">Everything is stored only on this device. Export a backup now and then, or to move to another phone or tablet.</p>
      <div class="row gap-s wrap">
        <button class="btn" id="exp">Export backup</button>
        <label class="btn">Import backup<input type="file" id="imp" accept="application/json,.json" hidden></label>
      </div>
      <div class="row gap-s wrap">
        ${samples ? `<button class="btn ghost danger" id="rmS">Remove ${samples} sample recipes</button>` : `<button class="btn ghost" id="addS">Add sample recipes</button>`}
      </div>
      <p class="small muted" id="storage"></p>
    </div>
    <p class="small muted center">Meal Planner · works offline · calorie figures are estimates</p>`;
  $('#sf', main).addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    state.settings = {
      ...s,
      kcalTarget: Math.max(800, +f.kcalTarget.value || 2000),
      autoPortion: f.autoPortion.checked,
      portionMin: +f.portionMin.value, portionMax: Math.max(+f.portionMin.value, +f.portionMax.value),
      diners: Math.max(1, +f.diners.value || 1),
      lunchPortions: Math.max(0, +f.lunchPortions.value || 0),
      weekStartDay: +f.weekStartDay.value,
      genCuisines: $$('input[name=gc]:checked', f).map(x => x.value),
    };
    if (state.settings.weekStartDay !== s.weekStartDay) state.week = weekStartFor(new Date(), state.settings.weekStartDay);
    await saveSettings(); toast('Settings saved');
  });
  $('#exp', main).addEventListener('click', async () => {
    const data = { app: 'meal-planner', version: 1, exported: new Date().toISOString(), settings: state.settings, recipes: await db.all('recipes'), plans: await db.all('plans') };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `meal-planner-backup-${ymd(new Date())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#imp', main).addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'meal-planner' || !Array.isArray(data.recipes)) throw new Error('not a backup');
      if (!confirm(`Import ${data.recipes.length} recipes and ${data.plans?.length || 0} week plans? Recipes with the same id are replaced.`)) return;
      await db.putMany('recipes', data.recipes);
      if (Array.isArray(data.plans)) await db.putMany('plans', data.plans);
      if (data.settings) { state.settings = { ...DEFAULT_SETTINGS, ...data.settings }; await saveSettings(); }
      state.recipes = await db.all('recipes'); state.plans = {}; indexRecipes();
      toast('Backup imported'); viewSettings(main);
    } catch { toast("That file isn't a Meal Planner backup"); }
  });
  $('#rmS', main)?.addEventListener('click', async () => {
    if (!confirm('Remove all sample recipes? Your own and imported recipes stay. Planned days using samples become empty.')) return;
    for (const r of state.recipes.filter(x => x.sample)) await db.del('recipes', r.id);
    state.recipes = state.recipes.filter(x => !x.sample); indexRecipes();
    toast('Samples removed'); viewSettings(main);
  });
  $('#addS', main)?.addEventListener('click', async () => { await seedSamples(); toast('Samples added'); viewSettings(main); });
  navigator.storage?.estimate?.().then(est => {
    const el = $('#storage', main);
    if (el && est) el.textContent = `Using ${(est.usage / 1024 / 1024).toFixed(1)} MB of storage.`;
  });
}

// ---------- start ----------
async function init() {
  state.settings = { ...DEFAULT_SETTINGS, ...(await db.getKV('settings', {})) };
  state.recipes = await db.all('recipes');
  indexRecipes();
  if (!(await db.getKV('seeded', false))) { await seedSamples(); await db.setKV('seeded', true); }
  state.week = weekStartFor(new Date(), state.settings.weekStartDay);
  requestPersistence();

  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

  // Android share target: ?url=… or ?text=… (Chrome often puts the link in "text")
  const params = new URLSearchParams(location.search);
  const shared = params.get('url') || (params.get('text') || '').match(/https?:\/\/\S+/)?.[0];
  if (shared) { history.replaceState(null, '', location.pathname); location.hash = 'import/' + encodeURIComponent(shared); }

  window.addEventListener('hashchange', route);
  route();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init().catch(err => {
  document.getElementById('main').innerHTML = `<p class="warn">The app couldn't start: ${esc(err.message)}</p>`;
  console.error(err);
});
