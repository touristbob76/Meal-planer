// Browse TheMealDB (free public recipe API) and turn results into draft recipes.
import { estimateRecipe } from './nutrition.js';

const API = 'https://www.themealdb.com/api/json/v1/1/';

const AREA_TO_CUISINE = {
  Chinese: 'Asian', Japanese: 'Asian', Thai: 'Asian', Malaysian: 'Asian', Vietnamese: 'Asian', Filipino: 'Asian', Korean: 'Asian',
  Greek: 'Mediterranean', Spanish: 'Mediterranean', Portuguese: 'Mediterranean', Croatian: 'Mediterranean', Italian: 'Italian',
  Moroccan: 'Middle Eastern', Egyptian: 'Middle Eastern', Tunisian: 'Middle Eastern', Turkish: 'Middle Eastern', Syrian: 'Middle Eastern',
  Mexican: 'Mexican', Indian: 'Indian', American: 'American', Canadian: 'American', French: 'French',
};
export const toCuisine = area => AREA_TO_CUISINE[area] || area || 'Other';

const UNHEALTHY = /deep[- ]?fr|battered|doughnut|donut|fritter|cheesecake|\bcake\b|brownie|pudding|pastry|pie\b|tart\b|cookie|fudge|toffee|syrup sponge|crumble|scone|pancake|waffle|bacon sandwich|full english|poutine|chips\b|cream sauce|carbonara|alfredo|beef wellington|lasagne|lasagna/i;
const SKIP_CATEGORIES = new Set(['Dessert', 'Breakfast', 'Starter', 'Goat']);
const MAX_KCAL = 800;
// This household likes mild food: leave out hot, curry-style and strongly flavored dishes.
const BOLD = /\bchill?i(es|s)?\b|\bchiles?\b|jalape|habanero|scotch bonnet|cayenne|sriracha|gochujang|harissa|chipotle|sambal|hot sauce|hot pepper|pepper flakes|cajun|\bjerk\b|\bspicy\b|\bcurry\b|vindaloo|garam masala|wasabi|kimchi|fish sauce|\bmiso\b|\bolives\b|capers|\bfeta\b|goats? cheese|blue cheese|anchov/i;

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('TheMealDB answered ' + r.status);
  return r.json();
}

export async function listAreas() {
  const d = await getJSON(API + 'list.php?a=list');
  return (d.meals || []).map(m => m.strArea).filter(a => a && a !== 'Unknown').sort();
}

function toDraft(m) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = (m['strIngredient' + i] || '').trim();
    const meas = (m['strMeasure' + i] || '').trim();
    if (ing) ingredients.push((meas ? meas + ' ' : '') + ing.toLowerCase());
  }
  const steps = String(m.strInstructions || '').split(/\r?\n+|(?<=\.)\s+(?=[A-Z])/).map(s => s.replace(/^(step\s*)?\d+[.):]?\s*/i, '').trim()).filter(s => s.length > 3);
  const isSide = m.strCategory === 'Side';
  const est = estimateRecipe(ingredients, 4);
  return {
    name: m.strMeal,
    type: isSide ? 'side' : 'meal',
    sideKind: isSide ? (/salad|slaw/i.test(m.strMeal) ? 'salad' : /potato|rice|bread|noodle|pasta|chips|fries/i.test(m.strMeal) ? 'starch' : 'veg') : undefined,
    cuisine: toCuisine(m.strArea),
    servings: 4,
    time: null,
    ingredients, steps,
    kcal: est.perServing.kcal, protein: est.perServing.protein, carbs: est.perServing.carbs, fat: est.perServing.fat, kcalAuto: true,
    unknownCount: est.unknown.length,
    tags: (m.strTags || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
    source: m.strSource || `https://www.themealdb.com/meal/${m.idMeal}`,
    category: m.strCategory,
    mealdbId: m.idMeal,
  };
}

/** Why a recipe would be filtered out as not healthy-ish, or '' if it passes. */
export function unhealthyReason(d) {
  if (SKIP_CATEGORIES.has(d.category)) return d.category.toLowerCase();
  if (UNHEALTHY.test(d.name)) return 'fried / rich dish';
  if (BOLD.test(d.name + '\n' + d.ingredients.join('\n'))) return 'spicy or bold';
  if (d.kcal > MAX_KCAL) return `about ${d.kcal} kcal per serving`;
  const heavy = d.ingredients.filter(i => /double cream|heavy cream|lard|suet|shortening|deep fry|oil for frying/i.test(i));
  if (heavy.length) return 'cream or deep-frying';
  return '';
}

/** Load all meals for an area with full details. onProgress(done, total). */
export async function loadArea(area, onProgress) {
  const list = (await getJSON(API + 'filter.php?a=' + encodeURIComponent(area))).meals || [];
  const out = [];
  let done = 0;
  const queue = list.slice();
  const worker = async () => {
    while (queue.length) {
      const m = queue.shift();
      try {
        const d = await getJSON(API + 'lookup.php?i=' + m.idMeal);
        if (d.meals?.[0]) out.push(toDraft(d.meals[0]));
      } catch { /* skip one failed meal */ }
      onProgress?.(++done, list.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
