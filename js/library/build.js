// Compact helpers for writing the built-in recipe library. Ingredients and steps are "|"-separated.
export const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const libId = name => 'lib-' + slug(name);
const split = s => (s || '').split('|').map(x => x.trim()).filter(Boolean);
const tagList = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);

/** A complete dinner on its own (e.g. chili, stir-fry with rice). Serves 4. */
export const meal = (name, cuisine, time, ings, steps, tags = '') => ({
  id: libId(name), name, type: 'meal', cuisine, time, servings: 4, ingredients: split(ings), steps: split(steps), tags: tagList(tags),
});
/** A main (usually a protein) that gets sides. sideKinds e.g. "starch,veg" or "starch,salad". Serves 4. */
export const main = (name, cuisine, time, sideKinds, ings, steps, tags = '') => ({
  ...meal(name, cuisine, time, ings, steps, tags), type: 'main', sideKinds: tagList(sideKinds),
});
/** A side: kind = starch | veg | salad. Salads name a dressing (by its name) and tablespoons per serving. Serves 4. */
export const side = (name, cuisine, kind, time, ings, steps, dressingName = '', tbsp = 2) => ({
  id: libId(name), name, type: 'side', sideKind: kind, cuisine, time, servings: 4, ingredients: split(ings), steps: split(steps), tags: [],
  ...(kind === 'salad' ? { dressing: dressingName ? libId(dressingName) : null, dressingTbsp: tbsp } : {}),
});
/** A make-ahead dressing. servings = tablespoons the batch makes, so nutrition is per tablespoon. */
export const dressing = (name, cuisine, yieldTbsp, keepsDays, ings, steps) => ({
  id: libId(name), name, type: 'dressing', cuisine, time: 10, servings: yieldTbsp, keepsDays, ingredients: split(ings), steps: split(steps), tags: ['make-ahead'],
});
