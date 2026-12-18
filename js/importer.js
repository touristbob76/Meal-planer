// Import a single recipe from a web page (schema.org Recipe data) or from pasted text.

function asArray(x) { return x == null ? [] : Array.isArray(x) ? x : [x]; }
function clean(s) {
  const d = document.createElement('textarea');
  d.innerHTML = String(s ?? '');
  return d.value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function findRecipeNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipeNode(n); if (r) return r; } return null; }
  const t = asArray(node['@type']).map(String);
  if (t.some(x => x.toLowerCase() === 'recipe')) return node;
  if (node['@graph']) return findRecipeNode(node['@graph']);
  if (node.mainEntity) return findRecipeNode(node.mainEntity);
  return null;
}

function flattenInstructions(ins) {
  const out = [];
  for (const i of asArray(ins)) {
    if (typeof i === 'string') {
      clean(i).split(/\n+|(?<=\.)\s{2,}/).map(s => s.trim()).filter(Boolean).forEach(s => out.push(s));
    } else if (i && typeof i === 'object') {
      if (i.itemListElement) out.push(...flattenInstructions(i.itemListElement));
      else if (i.text) out.push(clean(i.text));
      else if (i.name) out.push(clean(i.name));
    }
  }
  return out;
}

function parseISODuration(s) {
  const m = String(s || '').match(/P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const mins = (+m[1] || 0) * 60 + (+m[2] || 0);
  return mins || null;
}

const CUISINE_WORDS = [
  ['Italian', /italian|pasta|risotto|lasagn|parmesan|marinara|pesto/i],
  ['Mexican', /mexican|taco|enchilad|burrito|fajita|salsa|quesadill|tex-mex/i],
  ['Asian', /asian|chinese|thai|japanese|korean|vietnam|stir[- ]fry|teriyaki|soy sauce|sesame|ramen|pho|bulgogi|curry paste/i],
  ['Indian', /indian|tikka|masala|tandoori|dal\b|korma|biryani|garam/i],
  ['Mediterranean', /mediterranean|greek|souvlaki|tzatziki|feta|spanish|paella/i],
  ['Middle Eastern', /middle eastern|shawarma|falafel|shakshuka|tahini|za'atar|lebanese|moroccan|turkish/i],
  ['American', /american|burger|bbq|barbecue|cajun|southern|meatloaf|chili/i],
];
export function guessCuisine(text) {
  for (const [c, re] of CUISINE_WORDS) if (re.test(text)) return c;
  return '';
}

function fromSchema(r, url) {
  const name = clean(r.name) || 'Imported recipe';
  const ingredients = asArray(r.recipeIngredient || r.ingredients).map(clean).filter(Boolean);
  const steps = flattenInstructions(r.recipeInstructions);
  const yieldStr = asArray(r.recipeYield).map(String).join(' ');
  const servings = parseInt((yieldStr.match(/\d+/) || [])[0], 10) || 4;
  const kcalStr = r.nutrition?.calories;
  const kcal = kcalStr ? parseInt(String(kcalStr).replace(/[^\d.]/g, ''), 10) || null : null;
  const num = v => (v ? Math.round(parseFloat(String(v).replace(/[^\d.]/g, ''))) || null : null);
  const cuisineRaw = asArray(r.recipeCuisine).join(', ');
  return {
    name,
    cuisine: guessCuisine(cuisineRaw) || cuisineRaw.split(',')[0]?.trim() || guessCuisine(name + ' ' + ingredients.join(' ')),
    servings,
    time: parseISODuration(r.totalTime) || parseISODuration(r.cookTime) || null,
    ingredients,
    steps,
    kcal,
    protein: num(r.nutrition?.proteinContent),
    carbs: num(r.nutrition?.carbohydrateContent),
    fat: num(r.nutrition?.fatContent),
    source: url || '',
    tags: [],
  };
}

/** Parse HTML text of a recipe page. Returns a recipe draft or null. */
export function parseHTML(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent);
      const r = findRecipeNode(data);
      if (r) return fromSchema(r, url);
    } catch { /* malformed JSON-LD, try next */ }
  }
  return null;
}

/** Guess whether a draft is a whole meal, a side (and which kind) or a dressing. */
export function guessType(d) {
  const n = (d.name || '').toLowerCase();
  if (/dressing|vinaigrette|\branch\b|tahini sauce|tzatziki/.test(n)) return { type: 'dressing' };
  if (/\bsalad\b|\bslaw\b/.test(n) && !/chicken|salmon|tuna|shrimp|steak|beef|turkey|tofu|egg/.test(n)) return { type: 'side', sideKind: 'salad' };
  if (/\b(rice|potato(es)?|fries|wedges|mash|quinoa|couscous|polenta|bread|pilaf|noodles)\b/.test(n) && !/chicken|beef|pork|shrimp|salmon|turkey|fried rice|bowl/.test(n)) return { type: 'side', sideKind: 'starch' };
  const protein = /chicken|beef|pork|shrimp|salmon|turkey|tofu|steak|lamb|fish|cod|sausage|egg|tuna|lentil|chickpea|bean chili/;
  const notSide = /soup|stew|curry|pasta|bowl|casserole|lasagn|pie|bake\b|tacos?|burrito|sandwich|wrap/;
  if (/broccoli|carrots?|green beans|asparagus|vegetables|veggies|brussels|cauliflower|zucchini|spinach|kale|peas|bok choy|cabbage|mushrooms|eggplant|squash|beets|corn\b/.test(n)
    && !protein.test(n) && !notSide.test(n)) return { type: 'side', sideKind: 'veg' };
  return { type: 'meal' };
}

async function fetchText(url, helper) {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (res.ok) return await res.text();
  } catch { /* blocked by the site (CORS); try the helper */ }
  if (!helper) throw new Error('the site blocks other apps from reading it, and no fetch helper is set up');
  const res = await fetch(helper.replace(/\/$/, '') + '/?url=' + encodeURIComponent(url));
  if (!res.ok) throw new Error(`the fetch helper answered ${res.status}: ${(await res.text()).slice(0, 120)}`);
  return res.text();
}

/** Fetch a recipe page (directly, or through your fetch helper) and read its recipe data. */
export async function importFromURL(url, helper) {
  const html = await fetchText(url, helper);
  const r = parseHTML(html, url);
  if (!r) throw new Error('no recipe data found on that page');
  return { ...r, ...guessType(r) };
}

/** Quick check that the helper is reachable. */
export async function testHelper(helper) {
  const res = await fetch(helper.replace(/\/$/, '') + '/?ping=1');
  return res.ok && (await res.text()).includes('ok');
}

const QTY_START = /^\s*([\d½⅓⅔¼¾⅛]|one\b|a\b|an\b)/i;

/** Parse text the user copied from a recipe page (or page source). */
export function parsePastedText(text, url) {
  if (/<script|<html|"@type"/i.test(text)) {
    const r = parseHTML(/<html|<script/i.test(text) ? text : `<script type="application/ld+json">${text}</script>`, url);
    if (r) return { ...r, ...guessType(r) };
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const ingIdx = lines.findIndex(l => /^ingredients?\b/i.test(l));
  const stepIdx = lines.findIndex(l => /^(instructions|directions|method|steps|preparation)\b/i.test(l));
  let name = '';
  let ingredients = [];
  let steps = [];
  if (ingIdx >= 0) {
    name = lines.slice(0, ingIdx).find(l => l.length > 2 && l.length < 90) || '';
    const end = stepIdx > ingIdx ? stepIdx : lines.length;
    ingredients = lines.slice(ingIdx + 1, end);
    if (stepIdx > ingIdx) steps = lines.slice(stepIdx + 1);
  } else {
    name = QTY_START.test(lines[0] || '') ? '' : lines.shift() || '';
    for (const l of lines) (QTY_START.test(l) && l.length < 120 ? ingredients : steps).push(l);
  }
  steps = steps.map(s => s.replace(/^(step\s*)?\d+[.):]?\s*/i, '')).filter(s => s.length > 3);
  const servM = text.match(/(?:serves|servings|yield)\s*:?\s*(\d+)/i);
  const kcalM = text.match(/(\d{2,4})\s*(?:kcal|calories)/i);
  const draft = {
    name: name || 'Imported recipe',
    cuisine: guessCuisine(name + ' ' + ingredients.join(' ')),
    servings: servM ? +servM[1] : 4,
    time: null,
    ingredients,
    steps,
    kcal: kcalM ? +kcalM[1] : null,
    protein: null, carbs: null, fat: null,
    source: url || '',
    tags: [],
  };
  return { ...draft, ...guessType(draft) };
}
