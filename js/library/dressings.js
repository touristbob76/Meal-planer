import { dressing as D } from './build.js';

// Mild make-ahead dressings: no raw garlic, no heat, and a touch of sweetness to soften the vinegar or lemon.
const SHAKE = 'Shake everything in a closed jar for 20 seconds.|Taste; add a little more honey if it is too sharp.';
const WHISK = 'Whisk everything together until smooth.|Store in a sealed jar in the fridge.';

export const DRESSINGS = [
  D('Simple Lemon Vinaigrette', 'Any', 16, 7, '1/2 cup olive oil|1/4 cup lemon juice|1 tbsp honey|3 tbsp water|salt', SHAKE),
  D('Mild Honey-Mustard Dressing', 'Any', 16, 7, '1/2 cup plain greek yogurt|2 tbsp honey|1 tbsp dijon mustard|2 tbsp olive oil|3 tbsp water', WHISK),
  D('Light Buttermilk Ranch', 'American', 16, 5, '1/2 cup buttermilk|1/4 cup plain greek yogurt|3 tbsp light mayonnaise|1 tsp dill|1/4 tsp garlic powder|salt', WHISK),
  D('Creamy Parmesan Dressing', 'American', 16, 5, '1/2 cup plain greek yogurt|1/4 cup parmesan|2 tbsp olive oil|1 tbsp lemon juice|3 tbsp water', WHISK),
  D('Cool Yogurt-Dill Dressing', 'American', 16, 5, '3/4 cup plain greek yogurt|1 tbsp olive oil|1 tbsp lemon juice|1 tbsp dill|1 tsp honey|2 tbsp water|salt', WHISK),
  D('Sweet Poppy Seed Dressing', 'American', 16, 7, '1/2 cup plain greek yogurt|2 tbsp light mayonnaise|2 tbsp honey|1 tbsp apple cider vinegar|2 tsp poppy seeds|2 tbsp water', WHISK),
  D('Maple Cider Vinaigrette', 'American', 16, 7, '1/2 cup olive oil|1/4 cup apple cider vinegar|2 tbsp maple syrup|2 tbsp water|salt', SHAKE),
  D('Mild Balsamic Dressing', 'Italian', 16, 7, '1/2 cup olive oil|1/4 cup balsamic vinegar|1 tbsp honey|3 tbsp water|salt', SHAKE),
  D('Mild Italian Dressing', 'Italian', 16, 7, '1/2 cup olive oil|1/4 cup red wine vinegar|1 tbsp honey|1 tsp italian seasoning|3 tbsp water|salt', SHAKE),
  D('Honey-Lime Dressing', 'Mexican', 16, 7, '1/2 cup olive oil|1/4 cup lime juice|2 tbsp honey|2 tbsp water|salt', SHAKE),
  D('Honey-Soy Dressing', 'Asian', 16, 7, '1/3 cup canola oil|1/4 cup rice vinegar|2 tbsp low-sodium soy sauce|3 tbsp honey|1 tbsp water', SHAKE),
];
