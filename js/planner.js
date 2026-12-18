// Week planning logic: dates, portion sizing, auto-generation and the shopping list.
import { parseIngredient, matchFood, toGrams } from './nutrition.js';

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseYMD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); }
export function weekStartFor(date, startDay = 1) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() - startDay + 7) % 7;
  d.setDate(d.getDate() - diff);
  return ymd(d);
}
export function fmtDate(s) { const d = parseYMD(s); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }

export function emptyPlan(weekStart) {
  return { weekStart, days: Array.from({ length: 7 }, () => ({ dinner: null, locked: false })), firstLunch: null, checked: {}, extras: [] };
}

/** How many of "your" portions of a recipe you eat per meal so lunch + dinner hit the daily target. */
export function portionFactor(recipe, settings) {
  if (!recipe || !settings.autoPortion || !recipe.kcal) return 1;
  const ideal = settings.kcalTarget / 2;
  const raw = ideal / recipe.kcal;
  const r = Math.round(raw * 4) / 4;
  return Math.min(settings.portionMax, Math.max(settings.portionMin, r));
}

/**
 * Expand a plan into 7 day rows with lunch (yesterday's leftovers) + dinner and calorie totals.
 * prevPlan is last week's plan; its last dinner becomes this week's first lunch.
 */
export function expandWeek(plan, prevPlan, recipesById, settings) {
  const rows = [];
  const prevLast = prevPlan?.days?.[6]?.dinner;
  for (let i = 0; i < 7; i++) {
    const date = addDays(plan.weekStart, i);
    const dinner = recipesById[plan.days[i].dinner] || null;
    let lunch = null; let lunchSource = null;
    if (i > 0) { lunch = recipesById[plan.days[i - 1].dinner] || null; lunchSource = lunch ? 'leftover' : null; }
    else if (plan.firstLunch && recipesById[plan.firstLunch]) { lunch = recipesById[plan.firstLunch]; lunchSource = 'picked'; }
    else if (prevLast && recipesById[prevLast]) { lunch = recipesById[prevLast]; lunchSource = 'leftover'; }
    const df = portionFactor(dinner, settings);
    const lf = portionFactor(lunch, settings);
    const dinnerKcal = dinner?.kcal ? Math.round(dinner.kcal * df) : 0;
    const lunchKcal = lunch?.kcal ? Math.round(lunch.kcal * lf) : 0;
    const macro = (r, f, k) => (r && r[k] ? r[k] * f : 0);
    rows.push({
      i, date, dinner, lunch, lunchSource, dinnerFactor: df, lunchFactor: lf, dinnerKcal, lunchKcal,
      totalKcal: dinnerKcal + lunchKcal,
      protein: Math.round(macro(dinner, df, 'protein') + macro(lunch, lf, 'protein')),
      locked: plan.days[i].locked,
    });
  }
  return rows;
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Score a full 7-dinner lineup; lower is better. */
function scoreLineup(ids, byId, settings, recentIds) {
  let s = 0;
  const seen = new Map();
  const cuisineCount = new Map();
  ids.forEach((id, i) => {
    const r = byId[id];
    if (!r) { s += 1000; return; }
    seen.set(id, (seen.get(id) || 0) + 1);
    cuisineCount.set(r.cuisine, (cuisineCount.get(r.cuisine) || 0) + 1);
    // calorie fit: how far the clamped portion leaves you from half the target
    const f = portionFactor(r, settings);
    const kcal = r.kcal ? r.kcal * f : settings.kcalTarget / 2;
    s += Math.abs(kcal - settings.kcalTarget / 2) / 25;
    // prefer recipes that need little resizing (portion close to 1)
    if (settings.autoPortion) s += Math.abs(f - 1) * 4;
    if (i > 0 && byId[ids[i - 1]]?.cuisine === r.cuisine) s += 6; // same cuisine two nights running
    if (recentIds.has(id)) s += 5;
    if (r.favorite) s -= 3;
  });
  for (const n of seen.values()) if (n > 1) s += 40 * (n - 1);
  for (const n of cuisineCount.values()) if (n > 2) s += 5 * (n - 2);
  return s;
}

/** Fill every unlocked day. Tries many random lineups and keeps the best one. */
export function generateWeek(plan, recipes, settings, recentIds = new Set()) {
  const allowed = settings.genCuisines?.length ? new Set(settings.genCuisines) : null;
  let pool = recipes.filter(r => !r.excludeFromGen && (!allowed || allowed.has(r.cuisine)));
  if (!pool.length) pool = recipes.slice();
  if (!pool.length) return plan;
  const byId = Object.fromEntries(recipes.map(r => [r.id, r]));
  let best = null; let bestScore = Infinity;
  for (let t = 0; t < 600; t++) {
    const bag = shuffle(pool.map(r => r.id));
    const ids = plan.days.map(d => (d.locked && d.dinner ? d.dinner : null));
    let k = 0;
    for (let i = 0; i < 7; i++) {
      if (ids[i]) continue;
      if (k >= bag.length) { shuffle(bag); k = 0; }
      ids[i] = bag[k++];
    }
    const sc = scoreLineup(ids, byId, settings, recentIds);
    if (sc < bestScore) { bestScore = sc; best = ids; }
  }
  return { ...plan, days: plan.days.map((d, i) => (d.locked && d.dinner ? d : { ...d, dinner: best[i] })) };
}

/** Best single replacement for one day, different from the rest of the week. */
export function swapDay(plan, dayIndex, recipes, settings) {
  const current = plan.days[dayIndex].dinner;
  const used = new Set(plan.days.map(d => d.dinner));
  const byId = Object.fromEntries(recipes.map(r => [r.id, r]));
  const candidates = shuffle(recipes.filter(r => !used.has(r.id) && !r.excludeFromGen));
  if (!candidates.length) return plan;
  const ids = plan.days.map(d => d.dinner);
  let best = null; let bestScore = Infinity;
  for (const c of candidates.slice(0, 40)) {
    ids[dayIndex] = c.id;
    const sc = scoreLineup(ids, byId, settings, new Set([current])) + Math.random() * 4;
    if (sc < bestScore) { bestScore = sc; best = c.id; }
  }
  const days = plan.days.slice();
  days[dayIndex] = { ...days[dayIndex], dinner: best };
  return { ...plan, days };
}

/** Portions of a recipe to cook for one dinner: others eat a normal portion, you eat factor x2 (dinner + lunch). */
export function portionsToCook(recipe, settings) {
  const f = portionFactor(recipe, settings);
  const others = Math.max(0, settings.diners - 1);
  const extraLunches = Math.max(0, settings.lunchPortions - 1);
  return others + extraLunches + f * 2;
}

function niceQty(n) {
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n);
  const frac = n - whole;
  const fr = [[0, ''], [0.25, '¼'], [0.33, '⅓'], [0.5, '½'], [0.67, '⅔'], [0.75, '¾'], [1, '']];
  let bestF = fr[0];
  for (const f of fr) if (Math.abs(frac - f[0]) < Math.abs(frac - bestF[0])) bestF = f;
  const w = bestF[0] === 1 ? whole + 1 : whole;
  return (w ? String(w) : '') + bestF[1] || '0';
}

const UNIT_LABEL = { cup: 'cup', tbsp: 'tbsp', tsp: 'tsp', can: 'can', clove: 'clove', slice: 'slice', stalk: 'stalk', head: 'head', bunch: 'bunch', sprig: 'sprig', leaf: 'leaf', pkg: 'pkg', handful: 'handful', pinch: 'pinch', qt: 'qt', pint: 'pint' };

const GROUPED = new Set(['spice', 'fresh-herbs', 'oil', 'vinegar', 'balsamic', 'nuts', 'seeds', 'hoisin', 'gochujang', 'cheddar',
  'broth', 'farro', 'white-rice', 'pasta', 'rice-noodles', 'kidney-beans', 'white-fish', 'beef-steak', 'pork-loin', 'mustard', 'sriracha',
  'curry-paste', 'salsa', 'lettuce', 'cabbage', 'honey', 'sugar', 'wine', 'soy-sauce', 'flour', 'tortilla', 'pita', 'bun', 'mozzarella',
  'jalapeno', 'butternut', 'peas', 'lentils', 'onion', 'potato']);

/** Build a grouped shopping list for the plan. */
export function buildShoppingList(plan, recipesById, settings) {
  const meals = [];
  plan.days.forEach(d => { if (d.dinner && recipesById[d.dinner]) meals.push({ r: recipesById[d.dinner], portions: portionsToCook(recipesById[d.dinner], settings) }); });
  if (plan.firstLunch && recipesById[plan.firstLunch]) {
    const r = recipesById[plan.firstLunch];
    meals.push({ r, portions: portionFactor(r, settings) });
  }
  const items = new Map();
  for (const { r, portions } of meals) {
    const scale = portions / Math.max(1, r.servings || 1);
    for (const line of r.ingredients || []) {
      if (!line.trim() || /:\s*$/.test(line.trim())) continue;
      const p = parseIngredient(line);
      const food = matchFood(p.name);
      if (food && (food.id === 'water' || food.id === 'salt')) continue;
      const term = food ? (food.terms.find(t => p.name.toLowerCase().includes(t)) || food.terms[0]) : null;
      // foods that cover several different products (spices, oils, cheeses…) are listed per product
      const key = food ? (GROUPED.has(food.id) ? food.id + ':' + term.replace(/s$/, '') : food.id)
        : p.name.toLowerCase().replace(/,.*$/, '').replace(/\(.*?\)/g, '').trim();
      const label = food ? term : key;
      const cat = food ? food.cat : 'Other';
      if (!items.has(key)) items.set(key, { key, label, cat, grams: 0, units: {}, from: new Set(), loose: false });
      const it = items.get(key);
      it.from.add(r.name);
      if (p.qty == null && !p.unit) { it.loose = true; continue; }
      const q = (p.qty ?? 1) * scale;
      // keep counts in natural units (each, cups...) and also track grams for mixed units
      const u = p.unit || 'each';
      it.units[u] = (it.units[u] || 0) + q;
      const g = food ? toGrams({ ...p, qty: q }, food) : null;
      if (g != null) it.grams += g; else it.gramsUnknown = true;
    }
  }
  const list = [...items.values()].map(it => {
    const unitKeys = Object.keys(it.units);
    let amount = '';
    if (unitKeys.length === 1) {
      const u = unitKeys[0]; const q = it.units[u];
      if (u === 'each' || u === 'piece') amount = String(Math.max(1, Math.ceil(q - 0.1)));
      else if (u === 'g') amount = q >= 1000 ? (q / 1000).toFixed(1) + ' kg' : Math.round(q) + ' g';
      else if (u === 'oz' || u === 'lb') { const lb = u === 'lb' ? q : q / 16; amount = lb >= 1 ? niceQty(lb) + ' lb' : Math.round(q * (u === 'lb' ? 16 : 1)) + ' oz'; }
      else amount = niceQty(q) + ' ' + (UNIT_LABEL[u] || u) + (q >= 1.5 && !['tbsp', 'tsp', 'oz', 'lb', 'g', 'kg', 'ml'].includes(u) ? 's' : '');
    } else if (unitKeys.length > 1 && !it.gramsUnknown && it.grams > 0) {
      const lb = it.grams / 453.6;
      amount = lb >= 1 ? niceQty(lb) + ' lb' : Math.round(it.grams) + ' g';
    } else if (unitKeys.length > 1) {
      amount = unitKeys.map(u => niceQty(it.units[u]) + ' ' + (u === 'each' ? '' : UNIT_LABEL[u] || u)).join(' + ').trim();
    }
    if (it.loose && !amount) amount = 'some';
    return { key: it.key, label: it.label, cat: it.cat, amount, from: [...it.from] };
  });
  const order = ['Produce', 'Meat & Fish', 'Dairy & Eggs', 'Bakery', 'Frozen', 'Pantry', 'Spices', 'Other'];
  list.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat) || a.label.localeCompare(b.label));
  return list;
}
