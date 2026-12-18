import { dressing as D } from './build.js';

const SHAKE = 'Add everything to a jar, close the lid and shake hard for 20 seconds.|Taste and adjust salt or acid.';
const WHISK = 'Whisk everything together until smooth, adding a splash of water if too thick.|Store in a sealed jar in the fridge.';

export const DRESSINGS = [
  D('Lemon-Oregano Vinaigrette', 'Mediterranean', 16, 7, '1/3 cup olive oil|1/3 cup lemon juice|2 tbsp water|1 tsp dijon mustard|1 tsp honey|2 tsp oregano|1 clove garlic, grated|salt and pepper', SHAKE + '|Shake again before using; it keeps 1 week.'),
  D('Light Balsamic Vinaigrette', 'Italian', 16, 10, '1/3 cup balsamic vinegar|1/4 cup olive oil|3 tbsp water|1 tbsp dijon mustard|1 tsp honey|1 clove garlic, grated|salt and pepper', SHAKE),
  D('Yogurt Caesar Dressing', 'American', 16, 5, '1/2 cup plain greek yogurt|3 tbsp parmesan|2 tbsp lemon juice|1 tbsp olive oil|1 tsp dijon mustard|1 tsp worcestershire sauce|1 clove garlic, grated|3 tbsp water|black pepper', WHISK),
  D('Herb Buttermilk Ranch', 'American', 20, 7, '1/2 cup buttermilk|1/3 cup plain greek yogurt|2 tbsp light mayonnaise|1 tbsp dill|1 tbsp chives|1/2 tsp garlic powder|1/2 tsp onion powder|1 tsp lemon juice|salt and pepper', WHISK),
  D('Sesame-Ginger Dressing', 'Asian', 16, 10, '1/4 cup rice vinegar|3 tbsp low-sodium soy sauce|2 tbsp sesame oil|2 tbsp canola oil|1 tbsp honey|1 tbsp fresh ginger, grated|1 clove garlic, grated|2 tbsp water', SHAKE),
  D('Peanut-Lime Dressing', 'Asian', 16, 7, '1/4 cup peanut butter|3 tbsp lime juice|2 tbsp low-sodium soy sauce|1 tbsp honey|1 tsp sriracha|1 tsp fresh ginger|1/4 cup water', WHISK + '|It thickens in the fridge; loosen with warm water.'),
  D('Miso-Ginger Dressing', 'Asian', 16, 10, '2 tbsp white miso|1/4 cup rice vinegar|2 tbsp canola oil|1 tbsp sesame oil|1 tbsp honey|1 tbsp fresh ginger|3 tbsp water', WHISK),
  D('Cilantro-Lime Yogurt Dressing', 'Mexican', 16, 5, '1/2 cup plain greek yogurt|1/2 cup cilantro|3 tbsp lime juice|1 tbsp olive oil|1 clove garlic|1/2 tsp ground cumin|3 tbsp water|salt', 'Blend everything until smooth (or chop the cilantro very fine and whisk).|Keeps 5 days in the fridge.'),
  D('Chipotle-Lime Dressing', 'Mexican', 16, 7, '1/2 cup plain greek yogurt|1 tbsp chipotle in adobo, minced|2 tbsp lime juice|1 tbsp olive oil|1 tsp honey|3 tbsp water|salt', WHISK),
  D('Lemon-Tahini Dressing', 'Middle Eastern', 16, 7, '1/4 cup tahini|1/4 cup lemon juice|1/4 cup water|1 tbsp olive oil|1 clove garlic, grated|1/2 tsp ground cumin|salt', 'Whisk tahini and lemon (it will seize), then whisk in water until creamy.|Keeps 1 week.'),
  D('Tzatziki Dressing', 'Mediterranean', 20, 4, '3/4 cup plain greek yogurt|1/2 cucumber, grated and squeezed|1 tbsp lemon juice|1 tbsp olive oil|1 tbsp dill|1 clove garlic, grated|salt', 'Grate the cucumber and squeeze out the water.|Stir everything together. Best within 4 days.'),
  D('Honey-Dijon Vinaigrette', 'Any', 16, 10, '1/4 cup apple cider vinegar|1/4 cup olive oil|2 tbsp dijon mustard|1 tbsp honey|2 tbsp water|salt and pepper', SHAKE),
  D('Red Wine Herb Vinaigrette', 'Italian', 16, 10, '1/4 cup red wine vinegar|1/4 cup olive oil|2 tbsp water|1 tsp dijon mustard|1 tsp italian seasoning|1 tsp honey|1 clove garlic|salt and pepper', SHAKE),
  D('Cumin-Lime Vinaigrette', 'Mexican', 16, 7, '1/4 cup lime juice|1/4 cup olive oil|2 tbsp water|1 tsp ground cumin|1 tsp honey|1/2 tsp chili powder|1 clove garlic|salt', SHAKE),
  D('Mint-Yogurt Raita Dressing', 'Indian', 20, 4, '3/4 cup plain greek yogurt|1/4 cup mint, chopped|1 tbsp lemon juice|1/2 tsp ground cumin|1/4 cucumber, grated|3 tbsp water|salt', WHISK),
  D('Apple Cider Vinaigrette', 'Any', 16, 10, '1/4 cup apple cider vinegar|1/4 cup olive oil|2 tbsp water|1 tbsp maple syrup|1 tsp dijon mustard|1 small shallot, minced|salt and pepper', SHAKE),
];
