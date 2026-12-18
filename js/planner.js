// Week planning logic: plates (main + sides + dressings), portion sizing, food preferences,
// shopping-aware generation and the shopping list.
import { parseIngredient, matchFood, toGrams } from './nutrition.js';

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SIDE_KINDS = { starch: 'Starch', veg: 'Veg', salad: 'Salad' };
export const TYPES = { meal: 'Whole meal', main: 'Main', side: 'Side', dressing: 'Dressing' };
export const MAX_SIDES = 2;

// ---------- dates ----------
export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseYMD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); }
export function weekStartFor(date, startDay = 1) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() - startDay + 7) % 7));
  return ymd(d);
}
export function fmtDate(s) { return parseYMD(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
export function dayName(weekStart, i) { return DAY_NAMES[parseYMD(addDays(weekStart, i)).getDay()]; }

// ---------- plan shape ----------
export const isMainType = r => !!r && (r.type === 'meal' || r.type === 'main' || !r.type);
export function emptyPlate() { return { main: null, sides: [], dressings: {}, locked: false }; }
export function emptyPlan(weekStart) {
  return { weekStart, days: Array.from({ length: 7 }, emptyPlate), firstLunch: null, checked: {}, extras: [], made: {}, rated: {} };
}

// ---------- ingredient profile (per serving) ----------
const GROUPED = new Set(['spice', 'fresh-herbs', 'oil', 'vinegar', 'balsamic', 'nuts', 'seeds', 'hoisin', 'gochujang', 'cheddar',
  'broth', 'farro', 'white-rice', 'pasta', 'rice-noodles', 'kidney-beans', 'white-fish', 'beef-steak', 'pork-loin', 'mustard', 'sriracha',
  'curry-paste', 'salsa', 'lettuce', 'cabbage', 'honey', 'sugar', 'wine', 'soy-sauce', 'flour', 'tortilla', 'pita', 'bun', 'mozzarella',
  'jalapeno', 'butternut', 'peas', 'lentils', 'onion', 'potato']);
const PERISHABLE = new Set(['Produce', 'Meat & Fish', 'Dairy & Eggs', 'Bakery']);
const PLANT_PROTEIN = new Set(['tofu', 'chickpeas', 'lentils', 'lentils-cooked', 'black-beans', 'white-beans', 'kidney-beans', 'egg', 'edamame']);

// Typical store package sizes in grams, used to reduce half-used packs.
const PACKS = {
  'chicken-thigh': 900, 'chicken-breast': 900, 'ground-turkey': 454, 'turkey-breast': 900, ham: 454, 'ground-beef': 454, salmon: 450, shrimp: 454,
  'white-fish:cod': 454, 'white-fish:tilapia': 454, 'beef-steak:flank steak': 680, 'beef-steak:sirloin': 680, 'pork-loin:pork tenderloin': 560,
  tofu: 400, 'chicken-sausage': 340, 'turkey-bacon': 340,
  'fresh-herbs:cilantro': 50, 'fresh-herbs:parsley': 50, 'fresh-herbs:basil': 30, 'fresh-herbs:mint': 30, 'fresh-herbs:dill': 30,
  spinach: 142, kale: 280, 'lettuce:romaine': 300, 'lettuce:mixed green': 142, 'lettuce:arugula': 142, 'cabbage:red cabbage': 900,
  'cabbage:green cabbage': 900, 'cabbage:coleslaw mix': 397, 'green-onion': 100, mushrooms: 227, 'cherry-tomatoes': 300, celery: 450,
  broccoli: 340, 'bok-choy': 450, asparagus: 450, 'green-beans': 340,
  feta: 170, parmesan: 140, 'mozzarella:part-skim mozzarella': 226, 'mozzarella:mozzarella': 226, 'cheddar:cheddar': 226,
  'greek-yogurt': 907, 'sour-cream': 454, hummus: 283, 'cottage-cheese': 454,
  'coconut-milk-light': 400, 'coconut-milk': 400, 'tomato-paste': 170,
  'tortilla:corn tortilla': 700, 'tortilla-corn': 700, 'tortilla:tortilla': 450, 'pita:whole-wheat pita': 384, 'pita:pita': 384, 'bun:bun': 440,
};

function ingKey(p, food) {
  const term = food ? (food.terms.find(t => p.name.toLowerCase().includes(t)) || food.terms[0]) : null;
  const key = food ? (GROUPED.has(food.id) ? food.id + ':' + term.replace(/s$/, '') : food.id)
    : p.name.toLowerCase().replace(/,.*$/, '').replace(/\(.*?\)/g, '').trim();
  return { key, label: food ? term : key, cat: food ? food.cat : 'Other', foodId: food?.id };
}

const profCache = new WeakMap();
/** Map key -> { key, label, cat, grams per serving (null if unknown), qty/unit per serving } */
export function profile(r) {
  if (!r) return new Map();
  if (profCache.has(r)) return profCache.get(r);
  const m = new Map();
  const servings = Math.max(1, r.servings || 1);
  for (const line of r.ingredients || []) {
    if (!line.trim() || /:\s*$/.test(line.trim())) continue;
    const p = parseIngredient(line);
    const food = matchFood(p.name);
    if (food && (food.id === 'water' || food.id === 'salt')) continue;
    const k = ingKey(p, food);
    const g = food && p.qty != null ? toGrams(p, food) : (food && p.unit ? toGrams(p, food) : null);
    const e = m.get(k.key) || { ...k, eachG: food?.each || null, grams: 0, gramsUnknown: false, units: {}, loose: false };
    if (g != null) e.grams += g / servings; else e.gramsUnknown = true;
    if (p.qty == null && !p.unit) e.loose = true;
    else { const u = p.unit || 'each'; e.units[u] = (e.units[u] || 0) + (p.qty ?? 1) / servings; }
    m.set(k.key, e);
  }
  profCache.set(r, m);
  return m;
}

export function proteinOf(r) {
  let best = null; let g = 0;
  for (const e of profile(r).values()) {
    if ((e.cat === 'Meat & Fish' || PLANT_PROTEIN.has(e.foodId)) && e.grams > g) { g = e.grams; best = e; }
  }
  return best ? { key: best.key, label: best.label } : null;
}

// ---------- food likes / dislikes ----------
const wordCache = new Map();
function wordRe(w) {
  if (!wordCache.has(w)) {
    const esc = w.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    wordCache.set(w, new RegExp(`\\b${esc}(e?s)?\\b`, 'i'));
  }
  return wordCache.get(w);
}
/** Which of the given food words appear in this recipe's name or ingredients. */
export function foodsIn(r, words) {
  if (!r || !words?.length) return [];
  const text = r.name + '\n' + (r.ingredients || []).join('\n');
  return words.filter(w => w.trim() && wordRe(w).test(text));
}

// ---------- plates ----------
export function sideTbsp(side) { return side?.dressingTbsp || 2; }

/** Resolve a plate's recipes and per-portion calories. */
export function plateParts(plate, byId) {
  const main = plate ? byId[plate.main] || null : null;
  const sides = (plate?.sides || []).map(id => byId[id]).filter(Boolean);
  const dress = sides.filter(s => s.sideKind === 'salad').map(s => {
    const d = byId[plate.dressings?.[s.id]];
    return d ? { side: s, dressing: d, tbsp: sideTbsp(s) } : null;
  }).filter(Boolean);
  const kcal1 = (main?.kcal || 0) + sides.reduce((a, s) => a + (s.kcal || 0), 0) + dress.reduce((a, d) => a + (d.dressing.kcal || 0) * d.tbsp, 0);
  const protein1 = (main?.protein || 0) + sides.reduce((a, s) => a + (s.protein || 0), 0);
  return { main, sides, dress, kcal1, protein1 };
}

export function portionFactor(kcal1, settings) {
  if (!settings.autoPortion || !kcal1) return 1;
  const r = Math.round((settings.kcalTarget / 2 / kcal1) * 4) / 4;
  return Math.min(settings.portionMax, Math.max(settings.portionMin, r));
}

export function plateInfo(plate, byId, settings) {
  const parts = plateParts(plate, byId);
  const factor = portionFactor(parts.kcal1, settings);
  return { ...parts, factor, kcal: Math.round(parts.kcal1 * factor), protein: Math.round(parts.protein1 * factor) };
}

/** Portions of each part of a plate to cook: others eat normal portions, you eat factor x (dinner + lunch). */
export function portionsToCook(factor, settings) {
  return Math.max(0, settings.diners - 1) + Math.max(0, settings.lunchPortions - 1) + factor * 2;
}

/** 7 rows: lunch = yesterday's dinner plate (or picked), dinner plate, totals. */
export function expandWeek(plan, prevPlan, byId, settings) {
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(plan.weekStart, i);
    const dinnerPlate = plan.days[i];
    let lunchPlate = null; let lunchSource = null;
    if (i > 0) { if (plan.days[i - 1].main) { lunchPlate = plan.days[i - 1]; lunchSource = 'leftover'; } }
    else if (plan.firstLunch?.main && byId[plan.firstLunch.main]) { lunchPlate = plan.firstLunch; lunchSource = 'picked'; }
    else if (prevPlan?.days?.[6]?.main && byId[prevPlan.days[6].main]) { lunchPlate = prevPlan.days[6]; lunchSource = 'leftover'; }
    const dinner = dinnerPlate.main && byId[dinnerPlate.main] ? plateInfo(dinnerPlate, byId, settings) : null;
    const lunch = lunchPlate ? plateInfo(lunchPlate, byId, settings) : null;
    rows.push({
      i, date, dinner, lunch, lunchSource, locked: dinnerPlate.locked,
      totalKcal: (dinner?.kcal || 0) + (lunch?.kcal || 0),
      protein: (dinner?.protein || 0) + (lunch?.protein || 0),
    });
  }
  return rows;
}

// ---------- generation ----------
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pick = a => a[Math.floor(Math.random() * a.length)];
const OVERLAP = { off: 0, some: 1, strong: 2.5 };

/** Context with pools and preference checks, built once per generate/swap. */
export function makeContext(recipes, settings, recentIds = new Set()) {
  const dislikes = settings.dislikes || []; const likes = settings.likes || [];
  const allowed = settings.genCuisines?.length ? new Set(settings.genCuisines) : null;
  const ok = r => !r.retired && r.rating !== -1 && !foodsIn(r, dislikes).length;
  const byId = Object.fromEntries(recipes.map(r => [r.id, r]));
  let mains = recipes.filter(r => isMainType(r) && ok(r) && (!allowed || allowed.has(r.cuisine)));
  if (!mains.length) mains = recipes.filter(r => isMainType(r) && ok(r));
  const sides = recipes.filter(r => r.type === 'side' && ok(r));
  const dressings = recipes.filter(r => r.type === 'dressing' && ok(r));
  const likeCount = new Map(recipes.map(r => [r.id, foodsIn(r, likes).length]));
  return { byId, mains, sides, dressings, ok, likeCount, recentIds, settings };
}

function chooseSide(ctx, kind, cuisine, avoid) {
  const all = ctx.sides.filter(s => s.sideKind === kind && !avoid.has(s.id));
  if (!all.length) return null;
  const fit = all.filter(s => !s.cuisine || s.cuisine === 'Any' || s.cuisine === cuisine);
  const pool = fit.length && Math.random() < 0.8 ? fit : all;
  const liked = pool.filter(s => s.rating === 1 || ctx.likeCount.get(s.id));
  return pick(liked.length && Math.random() < 0.5 ? liked : pool);
}
function chooseDressing(ctx, side, cuisine) {
  const sug = ctx.byId[side.dressing];
  if (sug && ctx.ok(sug) && Math.random() < 0.7) return sug.id;
  if (!ctx.dressings.length) return null;
  const fit = ctx.dressings.filter(d => !d.cuisine || d.cuisine === 'Any' || d.cuisine === cuisine);
  return pick(fit.length ? fit : ctx.dressings).id;
}

/** Build a full plate around a main: default sides for "main" recipes, none for whole meals. */
export function buildPlate(ctx, main, avoidSides = new Set()) {
  const plate = { main: main.id, sides: [], dressings: {}, locked: false };
  if (main.type === 'main') {
    const kinds = (main.sideKinds?.length ? main.sideKinds : ['starch', 'veg']).slice(0, MAX_SIDES);
    for (const k of kinds) {
      const s = chooseSide(ctx, k, main.cuisine, new Set([...avoidSides, ...plate.sides]));
      if (s) { plate.sides.push(s.id); if (s.sideKind === 'salad') { const d = chooseDressing(ctx, s, main.cuisine); if (d) plate.dressings[s.id] = d; } }
    }
  }
  return plate;
}

/** Aggregate ingredient needs (grams) and which plates use each perishable key. */
function weekNeeds(plates, byId, settings) {
  const need = new Map(); // key -> { grams, plates:Set }
  plates.forEach((pl, di) => {
    if (!pl?.main) return;
    const info = plateParts(pl, byId);
    const f = portionFactor(info.kcal1, settings);
    const portions = portionsToCook(f, settings);
    for (const r of [info.main, ...info.sides]) {
      if (!r) continue;
      for (const e of profile(r).values()) {
        const n = need.get(e.key) || { grams: 0, plates: new Set(), cat: e.cat };
        n.grams += e.grams * portions; n.plates.add(di); need.set(e.key, n);
      }
    }
  });
  return need;
}

/** Score a week of plates; lower is better. */
export function scoreWeek(plates, ctx) {
  const { byId, settings, recentIds, likeCount } = ctx;
  const half = settings.kcalTarget / 2;
  let s = 0;
  const mainSeen = new Map(); const cuisineCount = new Map(); const proteinCount = new Map(); const sideSeen = new Map();
  let prevCuisine = null; let prevProtein = null;
  plates.forEach(pl => {
    const main = pl?.main ? byId[pl.main] : null;
    if (!main) { s += 200; prevCuisine = prevProtein = null; return; }
    const info = plateParts(pl, byId);
    const f = portionFactor(info.kcal1, settings);
    s += Math.abs((info.kcal1 || half) * f - half) / 25;
    if (settings.autoPortion) s += Math.abs(f - 1) * 4;
    mainSeen.set(main.id, (mainSeen.get(main.id) || 0) + 1);
    cuisineCount.set(main.cuisine, (cuisineCount.get(main.cuisine) || 0) + 1);
    if (main.cuisine && main.cuisine === prevCuisine) s += 6;
    prevCuisine = main.cuisine;
    const prot = proteinOf(main)?.key || null;
    if (prot) { proteinCount.set(prot, (proteinCount.get(prot) || 0) + 1); if (prot === prevProtein) s += 8; }
    prevProtein = prot;
    if (recentIds.has(main.id)) s += 5;
    for (const r of [main, ...info.sides]) {
      if (r.rating === 1) s -= 4;
      s -= Math.min(3, likeCount.get(r.id) || 0) * 2;
    }
    info.sides.forEach(x => sideSeen.set(x.id, (sideSeen.get(x.id) || 0) + 1));
  });
  for (const n of mainSeen.values()) if (n > 1) s += 40 * (n - 1);
  for (const n of sideSeen.values()) if (n > 1) s += 6 * (n - 1);
  for (const n of cuisineCount.values()) if (n > 2) s += 5 * (n - 2);
  for (const n of proteinCount.values()) if (n > 2) s += 30 * (n - 2);
  const w = OVERLAP[settings.overlap ?? 'some'] ?? 1;
  if (w) {
    for (const [key, n] of weekNeeds(plates, byId, settings)) {
      if (!PERISHABLE.has(n.cat)) continue;
      s += 0.3 * w; // every extra fresh item on the list costs a little
      if (n.plates.size >= 2) s -= 4 * w;
      const pack = PACKS[key];
      if (pack && n.grams > 0) {
        const packs = Math.max(1, Math.ceil(n.grams / pack - 0.05));
        s += 6 * w * ((packs * pack - n.grams) / pack) / packs;
      }
    }
  }
  return s;
}

/** Fill every unlocked day. Tries many random weeks and keeps the best one. */
export function generateWeek(plan, ctx) {
  if (!ctx.mains.length) return plan;
  let best = null; let bestScore = Infinity;
  for (let t = 0; t < 400; t++) {
    const bag = shuffle(ctx.mains.slice());
    let k = 0;
    const usedSides = new Set();
    const plates = plan.days.map(d => (d.locked && d.main ? d : null));
    plates.forEach(p => p?.sides?.forEach(x => usedSides.add(x)));
    for (let i = 0; i < 7; i++) {
      if (plates[i]) continue;
      if (k >= bag.length) { shuffle(bag); k = 0; }
      const pl = buildPlate(ctx, bag[k++], usedSides);
      pl.sides.forEach(x => usedSides.add(x));
      plates[i] = pl;
    }
    const sc = scoreWeek(plates, ctx);
    if (sc < bestScore) { bestScore = sc; best = plates; }
  }
  // Refine: try swapping single days (meal or sides) and keep changes that improve the week.
  const free = plan.days.map((d, i) => (d.locked && d.main ? -1 : i)).filter(i => i >= 0);
  if (free.length) {
    for (let t = 0; t < 1500; t++) {
      const i = pick(free);
      const plates = best.slice();
      const used = new Set(plates.flatMap((p, j) => (j === i ? [] : p.sides)));
      plates[i] = Math.random() < 0.7 ? buildPlate(ctx, pick(ctx.mains), used) : buildPlate(ctx, ctx.byId[plates[i].main], used);
      const sc = scoreWeek(plates, ctx);
      if (sc < bestScore) { bestScore = sc; best = plates; }
    }
  }
  return { ...plan, days: best.map((p, i) => (plan.days[i].locked && plan.days[i].main ? plan.days[i] : p)) };
}

/** Replace one day's meal with the best of a sample of candidates. */
export function swapDay(plan, i, ctx) {
  const used = new Set(plan.days.map(d => d.main));
  const cands = shuffle(ctx.mains.filter(r => !used.has(r.id))).slice(0, 50);
  if (!cands.length) return plan;
  let best = null; let bestScore = Infinity;
  const usedSides = new Set(plan.days.flatMap((d, j) => (j === i ? [] : d.sides || [])));
  for (const c of cands) {
    const pl = buildPlate(ctx, c, usedSides);
    const plates = plan.days.slice(); plates[i] = pl;
    const sc = scoreWeek(plates, ctx) + Math.random() * 6;
    if (sc < bestScore) { bestScore = sc; best = pl; }
  }
  const days = plan.days.slice(); days[i] = { ...best, locked: plan.days[i].locked };
  return { ...plan, days };
}

/** Replace one side on a day (same kind first). */
export function swapSide(plan, i, sideIdx, ctx) {
  const day = plan.days[i];
  const cur = ctx.byId[day.sides[sideIdx]];
  const main = ctx.byId[day.main];
  const kind = cur?.sideKind;
  const usedHere = new Set(day.sides);
  let cands = ctx.sides.filter(s => s.sideKind === kind && !usedHere.has(s.id));
  if (!cands.length) cands = ctx.sides.filter(s => !usedHere.has(s.id));
  if (!cands.length) return plan;
  const scored = shuffle(cands).slice(0, 30).map(s => {
    const pl = { ...day, sides: day.sides.map((x, j) => (j === sideIdx ? s.id : x)), dressings: { ...day.dressings } };
    delete pl.dressings[cur?.id];
    if (s.sideKind === 'salad') { const d = chooseDressing(ctx, s, main?.cuisine); if (d) pl.dressings[s.id] = d; }
    const plates = plan.days.slice(); plates[i] = pl;
    return { pl, sc: scoreWeek(plates, ctx) + Math.random() * 5 };
  }).sort((a, b) => a.sc - b.sc);
  const days = plan.days.slice(); days[i] = scored[0].pl;
  return { ...plan, days };
}

/** Perishable ingredient keys used by the week, optionally ignoring one day. */
export function weekFreshKeys(plan, byId, skipDay = -1) {
  const out = new Map();
  plan.days.forEach((d, i) => {
    if (i === skipDay || !d.main) return;
    const p = plateParts(d, byId);
    for (const r of [p.main, ...p.sides]) for (const e of profile(r).values()) if (PERISHABLE.has(e.cat)) out.set(e.key, e.label);
  });
  return out;
}
/** Labels of fresh ingredients this recipe shares with the given key map. */
export function sharedWith(r, keys) {
  const out = [];
  for (const e of profile(r).values()) if (PERISHABLE.has(e.cat) && keys.has(e.key)) out.push(e.label);
  return out;
}

// ---------- shopping list ----------
function niceQty(n) {
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n); const frac = n - whole;
  const fr = [[0, ''], [0.25, '¼'], [0.33, '⅓'], [0.5, '½'], [0.67, '⅔'], [0.75, '¾'], [1, '']];
  let b = fr[0];
  for (const f of fr) if (Math.abs(frac - f[0]) < Math.abs(frac - b[0])) b = f;
  const w = b[0] === 1 ? whole + 1 : whole;
  return ((w ? String(w) : '') + b[1]) || '0';
}
const UNIT_LABEL = { cup: 'cup', tbsp: 'tbsp', tsp: 'tsp', can: 'can', clove: 'clove', slice: 'slice', stalk: 'stalk', head: 'head', bunch: 'bunch', sprig: 'sprig', leaf: 'leaf', pkg: 'pkg', handful: 'handful', pinch: 'pinch', qt: 'qt', pint: 'pint' };
const NO_PLURAL = ['tbsp', 'tsp', 'oz', 'lb', 'g', 'kg', 'ml', 'l'];
function fmtGrams(g) { const lb = g / 453.6; return lb >= 1 ? niceQty(lb) + ' lb' : Math.round(g / 28.35) + ' oz'; }

function fmtAmount(it) {
  const units = Object.keys(it.units);
  if (units.length === 1) {
    const u = units[0]; const q = it.units[u];
    if (u === 'each' || u === 'piece') return String(Math.max(1, Math.ceil(q - 0.1)));
    if (u === 'g') return q >= 1000 ? (q / 1000).toFixed(1) + ' kg' : Math.round(q) + ' g';
    if (u === 'kg') return q.toFixed(1) + ' kg';
    if (u === 'oz' || u === 'lb') return fmtGrams(u === 'lb' ? q * 453.6 : q * 28.35);
    return niceQty(q) + ' ' + (UNIT_LABEL[u] || u) + (q >= 1.5 && !NO_PLURAL.includes(u) ? 's' : '');
  }
  // mixed units: countable produce (lemons, onions…) as a count, the rest by weight
  if (units.length > 1 && !it.gramsUnknown && it.grams > 0 && it.eachG && units.includes('each') && it.cat === 'Produce') return String(Math.max(1, Math.ceil(it.grams / it.eachG - 0.15)));
  if (units.length > 1 && !it.gramsUnknown && it.grams > 0) return fmtGrams(it.grams);
  if (units.length > 1) return units.map(u => niceQty(it.units[u]) + (u === 'each' ? '' : ' ' + (UNIT_LABEL[u] || u))).join(' + ');
  return it.loose ? 'some' : '';
}

/** Dressings needed this week: tbsp total and batches. */
export function dressingNeeds(plan, byId, settings) {
  const out = new Map();
  const add = (pl, portions, label) => {
    const p = plateParts(pl, byId);
    for (const d of p.dress) {
      const e = out.get(d.dressing.id) || { recipe: d.dressing, tbsp: 0, uses: [] };
      e.tbsp += d.tbsp * portions; e.uses.push(label); out.set(d.dressing.id, e);
    }
  };
  plan.days.forEach((d, i) => {
    if (!d.main) return;
    const f = plateInfo(d, byId, settings).factor;
    add(d, portionsToCook(f, settings), dayName(plan.weekStart, i));
  });
  if (plan.firstLunch?.main) add(plan.firstLunch, plateInfo(plan.firstLunch, byId, settings).factor, 'lunch');
  return [...out.values()].map(e => {
    const yieldT = Math.max(1, e.recipe.servings || 16);
    return { ...e, tbsp: Math.round(e.tbsp), batches: Math.max(1, Math.ceil(e.tbsp / yieldT - 0.05)), yieldTbsp: yieldT, made: !!plan.made?.[e.recipe.id] };
  });
}

/** Grouped shopping list: { items, dressings }. */
export function buildShoppingList(plan, byId, settings) {
  const items = new Map();
  const addRecipe = (r, scale, label) => {
    for (const e of profile(r).values()) {
      const it = items.get(e.key) || { key: e.key, label: e.label, cat: e.cat, eachG: e.eachG, grams: 0, gramsUnknown: false, units: {}, loose: false, from: new Set() };
      it.from.add(label);
      const servings = Math.max(1, r.servings || 1);
      const mult = scale * servings; // profile is per serving
      it.grams += e.grams * mult; if (e.gramsUnknown) it.gramsUnknown = true; if (e.loose) it.loose = true;
      for (const [u, q] of Object.entries(e.units)) it.units[u] = (it.units[u] || 0) + q * mult;
      items.set(e.key, it);
    }
  };
  const addPlate = (pl, portions, dayLabel) => {
    const p = plateParts(pl, byId);
    for (const r of [p.main, ...p.sides]) if (r) addRecipe(r, portions / Math.max(1, r.servings || 1), `${r.name} (${dayLabel})`);
  };
  plan.days.forEach((d, i) => {
    if (!d.main || !byId[d.main]) return;
    addPlate(d, portionsToCook(plateInfo(d, byId, settings).factor, settings), dayName(plan.weekStart, i));
  });
  if (plan.firstLunch?.main && byId[plan.firstLunch.main]) addPlate(plan.firstLunch, plateInfo(plan.firstLunch, byId, settings).factor, 'lunch');
  const dressings = dressingNeeds(plan, byId, settings);
  for (const d of dressings) if (!d.made) addRecipe(d.recipe, d.batches, `${d.recipe.name} (make ahead)`);

  const list = [...items.values()].map(it => {
    let packNote = '';
    const pack = PACKS[it.key];
    if (pack && it.grams > 0 && !it.gramsUnknown) {
      const packs = Math.max(1, Math.ceil(it.grams / pack - 0.05));
      const spare = packs * pack - it.grams;
      packNote = `${packs} pack${packs > 1 ? 's' : ''}` + (spare / pack > 0.25 ? ` · about ${fmtGrams(spare)} spare` : '');
    }
    return { key: it.key, label: it.label, cat: it.cat, amount: fmtAmount(it), from: [...it.from], packNote, shared: new Set([...it.from].map(f => f.replace(/ \(.*$/, ''))).size };
  });
  const order = ['Produce', 'Meat & Fish', 'Dairy & Eggs', 'Bakery', 'Frozen', 'Pantry', 'Spices', 'Other'];
  list.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat) || a.label.localeCompare(b.label));
  return { items: list, dressings };
}
