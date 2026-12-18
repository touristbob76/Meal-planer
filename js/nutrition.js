// Ingredient parsing + calorie/macro estimation.
// Values are approximate, per 100 g, based on typical USDA FoodData Central figures.
// cup = grams in one US cup, each = grams in one piece, can = grams in a typical can (drained where relevant).

const F = (id, terms, cat, kcal, p, c, f, units = {}, extra = {}) =>
  ({ id, terms, cat, kcal, p, c, f, ...units, ...extra });

export const FOODS = [
  // Meat & fish
  F('chicken-breast', ['chicken breast', 'chicken breasts', 'chicken tenders', 'chicken'], 'Meat & Fish', 120, 22.5, 0, 2.6, { each: 200, cup: 140 }),
  F('chicken-thigh', ['chicken thigh', 'chicken thighs'], 'Meat & Fish', 121, 19.7, 0, 4.1, { each: 110, cup: 140 }),
  F('ground-turkey', ['ground turkey', 'turkey mince', 'lean ground turkey', 'ground chicken', 'turkey'], 'Meat & Fish', 150, 19, 0, 8, { cup: 225 }),
  F('turkey-breast', ['turkey breast'], 'Meat & Fish', 114, 23.7, 0, 1.5, { cup: 140 }),
  F('ham', ['ham'], 'Meat & Fish', 120, 18, 2, 4.5, { cup: 140, slice: 28 }),
  F('ground-beef', ['lean ground beef', 'ground beef', 'beef mince', 'minced beef'], 'Meat & Fish', 176, 20, 0, 10, { cup: 225 }),
  F('beef-steak', ['sirloin', 'flank steak', 'steak', 'beef strips', 'stew beef', 'beef chuck', 'beef'], 'Meat & Fish', 160, 22, 0, 7, { each: 225, cup: 150 }),
  F('pork-loin', ['pork tenderloin', 'pork loin', 'pork chop', 'pork chops', 'pork'], 'Meat & Fish', 143, 21, 0, 6, { each: 170 }),
  F('salmon', ['salmon fillet', 'salmon fillets', 'salmon', 'trout', 'arctic char'], 'Meat & Fish', 208, 20, 0, 13, { each: 150 }),
  F('white-fish', ['cod', 'mahi mahi', 'mahi-mahi', 'snapper', 'tilapia', 'halibut', 'haddock', 'white fish', 'whitefish', 'pollock'], 'Meat & Fish', 85, 18.5, 0, 0.8, { each: 150 }),
  F('shrimp', ['shrimp', 'prawns', 'prawn', 'scallops'], 'Meat & Fish', 85, 20, 0, 0.5, { each: 12, cup: 145 }),
  F('tuna-can', ['canned tuna', 'tuna'], 'Meat & Fish', 116, 26, 0, 1, { can: 140, cup: 150 }),
  F('turkey-bacon', ['turkey bacon'], 'Meat & Fish', 226, 17, 2, 16, { each: 14, slice: 14 }),
  F('bacon', ['bacon'], 'Meat & Fish', 541, 37, 1.4, 42, { each: 8, slice: 8 }),
  F('chorizo', ['chorizo', 'pancetta', 'salami'], 'Meat & Fish', 455, 24, 2, 38, { each: 60, cup: 130 }),
  F('chicken-sausage', ['chicken sausage', 'turkey sausage'], 'Meat & Fish', 170, 15, 3, 10, { each: 85 }),
  // Eggs, dairy
  F('egg-white', ['egg whites', 'egg white'], 'Dairy & Eggs', 52, 11, 0.7, 0.2, { each: 33, cup: 243 }),
  F('egg', ['eggs', 'egg'], 'Dairy & Eggs', 143, 12.6, 0.7, 9.5, { each: 50, cup: 243 }),
  F('greek-yogurt', ['plain greek yogurt', 'greek yogurt', 'nonfat yogurt', 'yogurt'], 'Dairy & Eggs', 59, 10, 3.6, 0.4, { cup: 245 }),
  F('milk', ['skim milk', 'low-fat milk', 'milk'], 'Dairy & Eggs', 50, 3.3, 4.8, 2, { cup: 244 }),
  F('parmesan', ['parmesan', 'parmigiano', 'pecorino'], 'Dairy & Eggs', 431, 38, 4, 29, { cup: 100 }),
  F('feta', ['feta'], 'Dairy & Eggs', 264, 14, 4, 21, { cup: 150 }),
  F('mozzarella', ['part-skim mozzarella', 'mozzarella'], 'Dairy & Eggs', 254, 24, 3, 16, { cup: 112 }),
  F('cheddar', ['cheddar', 'monterey jack', 'mexican cheese', 'shredded cheese', 'cheese'], 'Dairy & Eggs', 403, 25, 1.3, 33, { cup: 113, slice: 21 }),
  F('cottage-cheese', ['cottage cheese'], 'Dairy & Eggs', 72, 12, 3, 1, { cup: 226 }),
  F('butter', ['butter'], 'Dairy & Eggs', 717, 0.9, 0.1, 81, { cup: 227 }),
  F('sour-cream', ['light sour cream', 'sour cream'], 'Dairy & Eggs', 136, 3.5, 7, 10, { cup: 230 }),
  // Plant proteins / legumes
  F('tofu', ['extra-firm tofu', 'firm tofu', 'tofu'], 'Pantry', 120, 13, 2.5, 7, { cup: 250 }),
  F('black-beans', ['black beans'], 'Pantry', 91, 6, 16.5, 0.3, { cup: 172, can: 250 }),
  F('chickpeas', ['chickpeas', 'garbanzo beans', 'garbanzo'], 'Pantry', 139, 7, 22.5, 2.6, { cup: 164, can: 250 }),
  F('kidney-beans', ['kidney beans', 'pinto beans', 'beans'], 'Pantry', 110, 7.5, 19, 0.5, { cup: 177, can: 250 }),
  F('white-beans', ['cannellini beans', 'cannellini', 'white beans', 'navy beans', 'great northern beans'], 'Pantry', 114, 7.3, 20, 0.4, { cup: 179, can: 250 }),
  F('lentils', ['red lentils', 'green lentils', 'brown lentils', 'lentils'], 'Pantry', 352, 25, 60, 1.1, { cup: 192 }, { cooked: 'lentils-cooked' }),
  F('lentils-cooked', ['cooked lentils'], 'Pantry', 116, 9, 20, 0.4, { cup: 198, can: 250 }),
  F('edamame', ['edamame'], 'Frozen', 121, 12, 9, 5, { cup: 155 }),
  // Grains & starches
  F('brown-rice', ['brown rice'], 'Pantry', 367, 7.5, 77, 3, { cup: 185 }, { cooked: 'brown-rice-cooked' }),
  F('brown-rice-cooked', ['cooked brown rice'], 'Pantry', 123, 2.7, 26, 1, { cup: 195 }),
  F('white-rice', ['jasmine rice', 'basmati rice', 'white rice', 'wild rice', 'rice'], 'Pantry', 365, 7, 80, 0.7, { cup: 185 }, { cooked: 'white-rice-cooked' }),
  F('white-rice-cooked', ['cooked rice', 'cooked white rice'], 'Pantry', 130, 2.7, 28, 0.3, { cup: 158 }),
  F('cauliflower-rice', ['cauliflower rice', 'riced cauliflower'], 'Produce', 25, 2, 5, 0.3, { cup: 107 }),
  F('quinoa', ['quinoa'], 'Pantry', 368, 14, 64, 6, { cup: 170 }, { cooked: 'quinoa-cooked' }),
  F('quinoa-cooked', ['cooked quinoa'], 'Pantry', 120, 4.4, 21, 1.9, { cup: 185 }),
  F('farro', ['farro', 'bulgur', 'barley', 'couscous'], 'Pantry', 350, 12, 72, 2, { cup: 170 }),
  F('pasta', ['whole-wheat spaghetti', 'whole wheat spaghetti', 'whole-wheat pasta', 'whole wheat pasta', 'whole-wheat penne', 'spaghetti', 'penne', 'rotini', 'fusilli', 'linguine', 'orzo', 'lasagna noodles', 'ziti', 'rigatoni', 'farfalle', 'pasta', 'macaroni'], 'Pantry', 348, 14, 72, 2.5, { cup: 100 }, { cooked: 'pasta-cooked' }),
  F('pasta-cooked', ['cooked pasta'], 'Pantry', 149, 6, 30, 1.7, { cup: 140 }),
  F('egg-noodles', ['egg noodles'], 'Pantry', 384, 14, 71, 4.4, { cup: 60 }),
  F('rice-noodles', ['rice noodles', 'soba noodles', 'udon', 'noodles'], 'Pantry', 360, 6, 80, 0.6, { cup: 90 }),
  F('oats', ['rolled oats', 'oats'], 'Pantry', 379, 13, 68, 6.5, { cup: 81 }),
  F('flour', ['whole-wheat flour', 'whole wheat flour', 'all-purpose flour', 'flour'], 'Pantry', 364, 10, 76, 1, { cup: 125 }),
  F('breadcrumbs', ['panko', 'breadcrumbs', 'bread crumbs'], 'Pantry', 395, 13, 72, 5, { cup: 60 }),
  F('cornstarch', ['cornstarch', 'corn starch'], 'Pantry', 381, 0.3, 91, 0.1, { cup: 128 }),
  F('tortilla-corn', ['corn tortillas', 'corn tortilla'], 'Bakery', 218, 5.7, 45, 2.9, { each: 26 }),
  F('tortilla', ['whole-wheat tortillas', 'whole wheat tortillas', 'flour tortillas', 'tortillas', 'tortilla', 'wraps', 'wrap'], 'Bakery', 300, 9, 50, 7, { each: 45 }),
  F('pita', ['whole-wheat pita', 'whole wheat pita', 'pita bread', 'pitas', 'pita', 'naan', 'flatbread'], 'Bakery', 266, 9.8, 55, 2.6, { each: 64 }),
  F('bun', ['whole-wheat buns', 'whole wheat buns', 'burger buns', 'buns', 'bun', 'rolls'], 'Bakery', 250, 10, 45, 4, { each: 55 }),
  F('bread', ['whole-grain bread', 'whole-wheat bread', 'bread'], 'Bakery', 250, 12, 43, 3.5, { each: 32, slice: 32 }),
  F('potato', ['baby potatoes', 'red potatoes', 'yukon gold potatoes', 'potatoes', 'potato'], 'Produce', 77, 2, 17, 0.1, { each: 213, cup: 150 }),
  F('sweet-potato', ['sweet potatoes', 'sweet potato', 'yams'], 'Produce', 86, 1.6, 20, 0.1, { each: 130, cup: 133 }),
  // Vegetables
  F('onion', ['yellow onion', 'red onion', 'white onion', 'onions', 'onion'], 'Produce', 40, 1.1, 9.3, 0.1, { each: 110, cup: 160 }),
  F('shallot', ['shallots', 'shallot'], 'Produce', 72, 2.5, 17, 0.1, { each: 30, cup: 160 }),
  F('green-onion', ['green onions', 'green onion', 'scallions', 'scallion', 'spring onions'], 'Produce', 32, 1.8, 7, 0.2, { each: 15, cup: 100, bunch: 100 }),
  F('garlic', ['garlic cloves', 'garlic'], 'Produce', 149, 6.4, 33, 0.5, { each: 3, cup: 136, head: 40 }),
  F('ginger', ['fresh ginger', 'ginger root', 'galangal paste', 'galangal', 'lemongrass stalks', 'lemongrass', 'ginger'], 'Produce', 80, 1.8, 18, 0.8, { cup: 96, each: 15 }),
  F('bell-pepper', ['red bell peppers', 'bell peppers', 'bell pepper', 'red pepper', 'green pepper', 'peppers', 'pepper strips'], 'Produce', 26, 1, 6, 0.3, { each: 120, cup: 150 }),
  F('jalapeno', ['jalapeños', 'jalapeno', 'jalapeño', 'chili pepper', 'chile', 'birds-eye chillies', 'birds-eye chilli', 'red chillies', 'red chilli', 'green chilli', 'chillies', 'chilli', 'chilies', 'chili'], 'Produce', 29, 0.9, 6.5, 0.4, { each: 14, cup: 90 }),
  F('zucchini', ['zucchini', 'courgettes', 'courgette', 'yellow squash', 'summer squash'], 'Produce', 17, 1.2, 3.1, 0.3, { each: 200, cup: 124 }),
  F('broccoli', ['broccoli florets', 'broccoli'], 'Produce', 34, 2.8, 7, 0.4, { cup: 91, each: 300, head: 300 }),
  F('cauliflower', ['cauliflower florets', 'cauliflower'], 'Produce', 25, 1.9, 5, 0.3, { cup: 107, each: 575, head: 575 }),
  F('spinach', ['baby spinach', 'spinach'], 'Produce', 23, 2.9, 3.6, 0.4, { cup: 30 }),
  F('kale', ['kale'], 'Produce', 35, 2.9, 4.4, 1.5, { cup: 21, bunch: 200 }),
  F('carrot', ['carrots', 'carrot'], 'Produce', 41, 0.9, 9.6, 0.2, { each: 61, cup: 128 }),
  F('celery', ['celery'], 'Produce', 16, 0.7, 3, 0.2, { each: 40, stalk: 40, cup: 101 }),
  F('cherry-tomatoes', ['cherry tomatoes', 'grape tomatoes'], 'Produce', 18, 0.9, 3.9, 0.2, { each: 17, cup: 149 }),
  F('diced-tomatoes', ['diced tomatoes', 'canned tomatoes', 'chopped tomatoes', 'tinned tomatoes', 'tinned tomatos', 'plum tomatoes', 'whole tomatoes', 'fire-roasted tomatoes'], 'Pantry', 24, 1.1, 5, 0.2, { cup: 240, can: 411 }),
  F('crushed-tomatoes', ['crushed tomatoes', 'tomato puree', 'tomato sauce', 'passata'], 'Pantry', 32, 1.6, 7, 0.3, { cup: 245, can: 411 }),
  F('tomato-paste', ['tomato paste'], 'Pantry', 82, 4.3, 19, 0.5, { cup: 262, can: 170 }),
  F('marinara', ['marinara sauce', 'marinara', 'pasta sauce'], 'Pantry', 50, 1.5, 8, 1.5, { cup: 250 }),
  F('tomato', ['roma tomatoes', 'tomatoes', 'tomato'], 'Produce', 18, 0.9, 3.9, 0.2, { each: 123, cup: 180 }),
  F('mushrooms', ['cremini mushrooms', 'mushrooms', 'mushroom'], 'Produce', 22, 3.1, 3.3, 0.3, { each: 18, cup: 70 }),
  F('green-beans', ['green beans'], 'Produce', 31, 1.8, 7, 0.2, { cup: 110 }),
  F('asparagus', ['asparagus'], 'Produce', 20, 2.2, 3.9, 0.1, { each: 16, cup: 134, bunch: 450 }),
  F('cabbage', ['red cabbage', 'green cabbage', 'coleslaw mix', 'slaw mix', 'chinese leaf', 'napa cabbage', 'savoy cabbage', 'cabbage'], 'Produce', 25, 1.3, 5.8, 0.1, { cup: 89, each: 900, head: 900 }),
  F('bok-choy', ['baby bok choy', 'bok choy', 'pak choi'], 'Produce', 13, 1.5, 2.2, 0.2, { cup: 70, each: 100, head: 100 }),
  F('lettuce', ['romaine', 'butter lettuce', 'lettuce leaves', 'lettuce', 'mixed greens', 'salad greens', 'arugula'], 'Produce', 17, 1.2, 3.3, 0.3, { cup: 47, each: 8, leaf: 8, head: 600 }),
  F('cucumber', ['english cucumber', 'cucumbers', 'cucumber'], 'Produce', 15, 0.7, 3.6, 0.1, { each: 300, cup: 120 }),
  F('avocado', ['avocados', 'avocado'], 'Produce', 160, 2, 8.5, 14.7, { each: 150, cup: 150 }),
  F('corn', ['corn kernels', 'sweet corn', 'sweetcorn', 'corn'], 'Frozen', 86, 3.3, 19, 1.4, { cup: 145, each: 100, can: 250 }),
  F('peas', ['frozen peas', 'green peas', 'peas', 'snap peas', 'snow peas'], 'Frozen', 81, 5.4, 14.5, 0.4, { cup: 145 }),
  F('eggplant', ['eggplant', 'aubergine'], 'Produce', 25, 1, 5.9, 0.2, { each: 450, cup: 82 }),
  F('butternut', ['butternut squash', 'squash', 'pumpkin puree', 'pumpkin'], 'Produce', 45, 1, 11.7, 0.1, { cup: 140, each: 1100 }),
  F('olives', ['kalamata olives', 'black olives', 'olives'], 'Pantry', 115, 0.8, 6, 10.7, { each: 4, cup: 135 }),
  F('artichokes', ['artichoke hearts', 'artichokes'], 'Pantry', 47, 3.3, 10.5, 0.2, { cup: 168, can: 240 }),
  F('roasted-peppers', ['roasted red peppers'], 'Pantry', 26, 1, 5, 0.3, { cup: 150, each: 70 }),
  F('sprouts', ['bean sprouts', 'bamboo shoots', 'bamboo shoot', 'water chestnuts', 'sprouts'], 'Produce', 30, 3, 6, 0.2, { cup: 104 }),
  F('radish',['radishes', 'radish'], 'Produce', 16, 0.7, 3.4, 0.1, { each: 5, cup: 116, bunch: 200 }),
  F('beet', ['beets', 'beet', 'beetroot'], 'Produce', 43, 1.6, 10, 0.2, { each: 130, cup: 136 }),
  F('brussels', ['brussels sprouts', 'brussels sprout'], 'Produce', 43, 3.4, 9, 0.3, { each: 19, cup: 88 }),
  F('fennel', ['fennel bulb', 'fennel'], 'Produce', 31, 1.2, 7.3, 0.2, { each: 235, cup: 87 }),
  F('leek', ['leeks', 'leek'], 'Produce', 61, 1.5, 14, 0.3, { each: 89, cup: 89 }),
  F('parsnip', ['parsnips', 'parsnip', 'turnips', 'turnip'], 'Produce', 75, 1.2, 18, 0.3, { each: 130, cup: 133 }),
  F('okra', ['okra'], 'Produce', 33, 1.9, 7.5, 0.2, { cup: 100 }),
  F('chard', ['swiss chard', 'chard', 'collard greens', 'collards'], 'Produce', 25, 2, 4.5, 0.3, { cup: 36, bunch: 300 }),
  F('orange-juice', ['orange juice'], 'Produce', 45, 0.7, 10.4, 0.2, { cup: 248 }),
  F('orange', ['oranges', 'orange', 'clementines', 'clementine', 'mandarin'], 'Produce', 47, 0.9, 12, 0.1, { each: 130, cup: 180 }),
  F('berries', ['strawberries', 'blueberries', 'raspberries', 'berries'], 'Produce', 40, 0.8, 9.5, 0.4, { cup: 150, each: 12 }),
  F('pear', ['pears', 'pear'], 'Produce', 57, 0.4, 15, 0.1, { each: 178, cup: 140 }),
  F('pomegranate', ['pomegranate seeds', 'pomegranate arils'], 'Produce', 83, 1.7, 19, 1.2, { cup: 174 }),
  F('goat-cheese', ['goat cheese', 'chevre', 'blue cheese', 'gorgonzola'], 'Dairy & Eggs', 330, 20, 2, 27, { cup: 120 }),
  F('ricotta', ['part-skim ricotta', 'ricotta'], 'Dairy & Eggs', 138, 11, 5, 8, { cup: 246 }),
  F('buttermilk', ['buttermilk'], 'Dairy & Eggs', 40, 3.3, 4.8, 0.9, { cup: 245 }),
  F('polenta', ['polenta', 'cornmeal', 'grits'], 'Pantry', 370, 8, 79, 1.8, { cup: 160 }),
  F('capers', ['capers'], 'Pantry', 23, 2.4, 4.9, 0.9, { cup: 135 }),
  F('sun-dried', ['sun-dried tomatoes'], 'Pantry', 213, 5, 23, 14, { cup: 110 }),
  F('miso', ['white miso', 'miso paste', 'miso'], 'Pantry', 198, 12, 26, 6, { cup: 275 }),
  F('mirin', ['mirin'], 'Pantry', 240, 0.2, 43, 0, { cup: 240 }),
  F('lamb', ['lean ground lamb', 'lamb'], 'Meat & Fish', 200, 20, 0, 13, { cup: 225, each: 150 }),
  // Fruit
  F('lemon-juice', ['lemon juice'], 'Produce', 22, 0.4, 6.9, 0.2, { cup: 244 }),
  F('lime-juice', ['lime juice'], 'Produce', 25, 0.4, 8.4, 0.1, { cup: 242 }),
  F('lemon', ['lemon zest', 'lemons', 'lemon'], 'Produce', 29, 1.1, 9.3, 0.3, { each: 60, cup: 96 }),
  F('lime', ['lime zest', 'limes', 'lime'], 'Produce', 30, 0.7, 10.5, 0.2, { each: 67, cup: 96 }),
  F('mango', ['mango'], 'Produce', 60, 0.8, 15, 0.4, { each: 200, cup: 165 }),
  F('pineapple', ['pineapple'], 'Produce', 50, 0.5, 13, 0.1, { cup: 165 }),
  F('apple', ['apples', 'apple'], 'Produce', 52, 0.3, 14, 0.2, { each: 182, cup: 125 }),
  F('raisins', ['raisins', 'dried cranberries'], 'Pantry', 299, 3, 79, 0.5, { cup: 145 }),
  // Fats, oils, nuts
  F('oil', ['extra-virgin olive oil', 'olive oil', 'sesame oil', 'avocado oil', 'canola oil', 'vegetable oil', 'coconut oil', 'oil'], 'Pantry', 884, 0, 0, 100, { cup: 216 }),
  F('cooking-spray', ['cooking spray', 'nonstick spray'], 'Pantry', 0, 0, 0, 0, { cup: 0 }),
  F('peanut-butter', ['peanut butter', 'almond butter'], 'Pantry', 588, 25, 20, 50, { cup: 258 }),
  F('tahini', ['tahini'], 'Pantry', 595, 17, 21, 54, { cup: 240 }),
  F('nuts', ['peanuts', 'cashews', 'almonds', 'walnuts', 'pine nuts', 'pecans', 'nuts'], 'Pantry', 600, 20, 20, 52, { cup: 140 }),
  F('seeds', ['sesame seeds', 'pumpkin seeds', 'pepitas', 'sunflower seeds', 'chia seeds', 'poppy seeds'], 'Pantry', 570, 19, 23, 48, { cup: 144 }),
  F('coconut-milk-light', ['light coconut milk', 'lite coconut milk'], 'Pantry', 74, 0.7, 2.8, 6.6, { cup: 240, can: 400 }),
  F('coconut-milk', ['coconut milk', 'coconut cream'], 'Pantry', 197, 2, 2.8, 21, { cup: 240, can: 400 }),
  F('hummus', ['hummus'], 'Pantry', 166, 7.9, 14, 9.6, { cup: 246 }),
  // Sauces & condiments
  F('soy-sauce', ['low-sodium soy sauce', 'soy sauce', 'tamari', 'coconut aminos'], 'Pantry', 53, 8, 5, 0.1, { cup: 255 }),
  F('fish-sauce', ['fish sauce', 'worcestershire sauce', 'worcestershire'], 'Pantry', 35, 5, 3.6, 0, { cup: 288 }),
  F('hoisin', ['hoisin sauce', 'hoisin', 'oyster sauce', 'teriyaki sauce', 'sweet chilli sauce', 'sweet chili sauce', 'chilli jam'], 'Pantry', 220, 3.3, 44, 3.4, { cup: 256 }),
  F('gochujang', ['gochujang', 'chili garlic sauce', 'sambal'], 'Pantry', 200, 4, 40, 2, { cup: 260 }),
  F('sriracha', ['sriracha', 'hot sauce', 'chipotle in adobo', 'chipotle peppers', 'chipotle'], 'Pantry', 93, 2, 19, 0.9, { cup: 280 }),
  F('curry-paste', ['red curry paste', 'green curry paste', 'curry paste', 'tamarind paste', 'tamarind'], 'Pantry', 120, 2, 14, 6, { cup: 240 }),
  F('salsa', ['salsa verde', 'salsa'], 'Pantry', 36, 1.5, 7, 0.2, { cup: 260 }),
  F('enchilada-sauce', ['enchilada sauce'], 'Pantry', 40, 1, 7, 1.2, { cup: 245, can: 284 }),
  F('bbq-sauce', ['bbq sauce', 'barbecue sauce'], 'Pantry', 172, 0.8, 41, 0.6, { cup: 280 }),
  F('ketchup', ['ketchup'], 'Pantry', 101, 1, 27, 0.1, { cup: 240 }),
  F('mustard', ['dijon mustard', 'whole-grain mustard', 'mustard'], 'Pantry', 66, 4, 5.8, 3.3, { cup: 250 }),
  F('mayo', ['light mayonnaise', 'mayonnaise', 'mayo'], 'Pantry', 324, 1, 9, 33, { cup: 232 }),
  F('pesto', ['pesto'], 'Pantry', 450, 5, 6, 45, { cup: 260 }),
  F('balsamic', ['balsamic vinegar', 'balsamic'], 'Pantry', 88, 0.5, 17, 0, { cup: 255 }),
  F('vinegar', ['red wine vinegar', 'sherry vinegar', 'white wine vinegar', 'rice vinegar', 'apple cider vinegar', 'vinegar'], 'Pantry', 19, 0, 0.9, 0, { cup: 240 }),
  F('honey', ['honey', 'agave'], 'Pantry', 304, 0.3, 82, 0, { cup: 339 }),
  F('maple', ['maple syrup'], 'Pantry', 260, 0, 67, 0.1, { cup: 315 }),
  F('sugar', ['brown sugar', 'sugar', 'coconut sugar'], 'Pantry', 380, 0, 98, 0, { cup: 220 }),
  F('broth', ['low-sodium chicken broth', 'chicken broth', 'vegetable broth', 'beef broth', 'chicken stock', 'vegetable stock', 'stock', 'broth'], 'Pantry', 6, 0.6, 0.6, 0.2, { cup: 240, can: 400 }),
  F('wine', ['dry white wine', 'white wine', 'red wine'], 'Pantry', 82, 0.1, 2.6, 0, { cup: 240 }),
  // Herbs & spices (small quantities)
  F('fresh-herbs', ['cilantro', 'parsley', 'basil', 'mint', 'dill', 'chives', 'fresh herbs'], 'Produce', 23, 2.5, 3.7, 0.6, { cup: 16, bunch: 50, each: 1, sprig: 1 }),
  F('spice', ['garlic powder', 'onion powder', 'chili powder', 'smoked paprika', 'paprika', 'ground cumin', 'cumin', 'coriander', 'turmeric', 'garam masala', 'curry powder', 'cinnamon', 'five spice powder', 'five spice', 'oregano', 'thyme', 'rosemary', 'italian seasoning', 'red pepper flakes', 'chili flakes', 'cayenne', 'five-spice', 'za\'atar', 'sumac', 'bay leaves', 'bay leaf', 'black pepper', 'taco seasoning', 'cajun seasoning', 'everything seasoning', 'herbs de provence', 'ground ginger', 'chinese five-spice', 'nutmeg', 'allspice', 'cardamom', 'spices'], 'Spices', 300, 12, 55, 8, { cup: 96, each: 0.2 }),
  F('salt', ['kosher salt', 'sea salt', 'salt and pepper', 'stock cube', 'bouillon cube', 'salt', 'pepper'], 'Spices', 0, 0, 0, 0, { cup: 290 }),
  F('water', ['water', 'ice'], 'Other', 0, 0, 0, 0, { cup: 240 }),
];

const FOOD_BY_ID = Object.fromEntries(FOODS.map(f => [f.id, f]));

// Pre-build term list sorted longest first so "sweet potato" wins over "potato".
const norm = s => ' ' + String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9'\- ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const TERMS = FOODS.flatMap(f => f.terms.map(t => ({ t: norm(t), f }))).sort((a, b) => b.t.length - a.t.length);

const UNIT_ALIASES = {
  g: ['g', 'gram', 'grams', 'gr'],
  kg: ['kg', 'kilogram', 'kilograms'],
  oz: ['oz', 'ounce', 'ounces'],
  lb: ['lb', 'lbs', 'pound', 'pounds'],
  ml: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'],
  l: ['l', 'liter', 'liters', 'litre', 'litres'],
  cup: ['cup', 'cups', 'c'],
  tbsp: ['tbsp', 'tbsps', 'tbs', 'tbls', 'tblsp', 'tblspn', 'tablesp', 'tablespoon', 'tablespoons', 'tbl', 'T'],
  tsp: ['tsp', 'tsps', 'teaspoon', 'teaspoons', 't'],
  can: ['can', 'cans', 'tin', 'tins', 'jar', 'jars'],
  clove: ['clove', 'cloves'],
  slice: ['slice', 'slices'],
  stalk: ['stalk', 'stalks', 'rib', 'ribs'],
  head: ['head', 'heads'],
  bunch: ['bunch', 'bunches'],
  sprig: ['sprig', 'sprigs'],
  leaf: ['leaf', 'leaves'],
  piece: ['piece', 'pieces', 'fillet', 'fillets', 'breast', 'breasts', 'thigh', 'thighs', 'whole', 'each'],
  pinch: ['pinch', 'pinches', 'dash', 'dashes'],
  pkg: ['package', 'packages', 'pkg', 'pack', 'packet', 'bag', 'bags', 'block', 'blocks'],
  handful: ['handful', 'handfuls', 'handfull', 'handfulls'],
  qt: ['quart', 'quarts', 'qt'],
  pint: ['pint', 'pints', 'pt'],
};
const UNIT_LOOKUP = {};
for (const [u, list] of Object.entries(UNIT_ALIASES)) for (const a of list) UNIT_LOOKUP[a] = u;

const SIZE_WORDS = { small: 0.7, medium: 1, large: 1.3, 'extra-large': 1.5, big: 1.3 };

const UNICODE_FRAC = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅙': '1/6' };

function parseNumber(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`;
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|to)\s*(${NUM}))?\s*`);

/** Parse "1 1/2 cups brown rice, rinsed" -> { qty, unit, name, size, packG, raw } */
export function parseIngredient(line) {
  const raw = String(line || '').trim();
  let s = raw.replace(/[½⅓⅔¼¾⅕⅛⅜⅝⅞⅙]/g, ch => ' ' + UNICODE_FRAC[ch]).replace(/(\d)\s+(\d\/)/, '$1 $2');
  s = s.replace(/^[-•*▢□◻️\s]+/, '').replace(/\s+/g, ' ').trim();
  // "Juice of 1 lemon" -> "1 lemon juice" (≈ 3 tbsp per lemon, 2 per lime)
  // "Zest of 1 lemon" -> 1 tsp zest per fruit
  const zm = s.match(/^zest of (\S+) (lemons?|limes?|oranges?)\b/i);
  if (zm) s = `${parseNumber(zm[1]) || 1} tsp ${zm[2].replace(/s$/, '')} zest`;
  s = s.replace(/^(zest and juice|juice and zest|juice\/zest|zest\/juice) of /i, 'juice of ');
  const jm = s.match(/^juice of (\S+) (lemons?|limes?)\b(.*)$/i);
  if (jm) s = `${jm[1]} ${/lemon/i.test(jm[2]) ? '3 tbsp lemon juice' : '2 tbsp lime juice'}`.replace(/^(\S+) (\d+) tbsp/, (_, a, b) => `${(parseNumber(a) || 1) * b} tbsp`);
  let qty = null;
  const m = s.match(QTY_RE);
  if (m) {
    const a = parseNumber(m[1]);
    const b = m[2] ? parseNumber(m[2]) : null;
    qty = b != null ? (a + b) / 2 : a;
    s = s.slice(m[0].length);
  } else if (/^(a|an|one)\s/i.test(s)) {
    qty = 1; s = s.replace(/^(a|an|one)\s/i, '');
  }
  // package size in parentheses e.g. "(15 oz)" or "(400g)"
  let packG = null;
  const pm = s.match(/\((\d*\.?\d+)\s*-?\s*(oz|ounce|ounces|g|grams|ml|lb)\b[^)]*\)/i);
  if (pm) {
    const v = parseFloat(pm[1]); const u = pm[2].toLowerCase();
    packG = u.startsWith('oz') || u.startsWith('ounce') ? v * 28.35 : u === 'lb' ? v * 453.6 : v;
    s = s.replace(pm[0], ' ').replace(/\s+/g, ' ').trim();
  }
  let size = 1;
  const sw = s.match(/^(small|medium|large|extra-large|big)\s+/i);
  if (sw) { size = SIZE_WORDS[sw[1].toLowerCase()]; s = s.slice(sw[0].length); }
  let unit = null;
  const um = s.match(/^([A-Za-z]+)\.?(\s+|$)/);
  if (um) {
    const word = um[1];
    const u = UNIT_LOOKUP[word] || UNIT_LOOKUP[word.toLowerCase()];
    // avoid treating a lone "c"/"t" as unit unless qty present
    if (u && !(word.length === 1 && qty == null)) { unit = u; s = s.slice(um[0].length); }
  }
  s = s.replace(/^of\s+/i, '');
  const sw2 = s.match(/^(small|medium|large|extra-large|big)\s+/i);
  if (sw2) { size = SIZE_WORDS[sw2[1].toLowerCase()]; s = s.slice(sw2[0].length); }
  return { raw, qty, unit, name: s.trim(), size, packG };
}

export function matchFood(name) {
  const n = norm(name);
  for (const { t, f } of TERMS) {
    if (n.includes(t)) {
      if (f.cooked && /\bcooked\b|\bleftover\b/.test(n)) return FOOD_BY_ID[f.cooked];
      return f;
    }
  }
  return null;
}

/** Grams for a parsed ingredient + matched food, or null if impossible. */
export function toGrams(p, food) {
  const q = p.qty == null ? null : p.qty;
  const cupG = food?.cup;
  const eachG = food?.each;
  switch (p.unit) {
    case 'g': return q ?? null;
    case 'kg': return q != null ? q * 1000 : null;
    case 'oz': return q != null ? q * 28.35 : null;
    case 'lb': return q != null ? q * 453.6 : null;
    case 'ml': return q != null && cupG != null ? q * cupG / 240 : q;
    case 'l': return q != null && cupG != null ? q * 1000 * cupG / 240 : (q != null ? q * 1000 : null);
    case 'qt': return q != null && cupG != null ? q * 4 * cupG : null;
    case 'pint': return q != null && cupG != null ? q * 2 * cupG : null;
    case 'cup': return q != null && cupG != null ? q * cupG : null;
    case 'tbsp': return q != null && cupG != null ? q * cupG / 16 : null;
    case 'tsp': return q != null && cupG != null ? q * cupG / 48 : null;
    case 'pinch': return 0.3 * (q ?? 1);
    case 'can': return (q ?? 1) * (food?.can ?? p.packG ?? 400);
    case 'pkg': return (q ?? 1) * (p.packG ?? food?.pkg ?? 400);
    case 'handful': return (q ?? 1) * 30;
    case 'head': return (q ?? 1) * (food?.head ?? eachG ?? null);
    case 'bunch': return (q ?? 1) * (food?.bunch ?? 100);
    case 'stalk': return (q ?? 1) * (food?.stalk ?? eachG ?? 40);
    case 'slice': return (q ?? 1) * (food?.slice ?? eachG ?? 25);
    case 'leaf': return (q ?? 1) * (food?.leaf ?? eachG ?? 1);
    case 'sprig': return (q ?? 1) * (food?.sprig ?? 1);
    case 'clove': return (q ?? 1) * (food?.id === 'garlic' ? 3 : eachG ?? 3);
    case 'piece':
    case null:
    default:
      if (q == null) return null;
      if (p.packG) return q * p.packG;
      if (eachG != null) return q * eachG * p.size;
      return null;
  }
}

const TO_TASTE = /\bto taste\b|\bfor serving\b|\bto serve\b|\boptional\b|\bfor garnish\b|\bfor frying\b/i;

/** Estimate a whole recipe. Returns totals + per-serving + list of lines we could not count. */
export function estimateRecipe(ingredientLines, servings = 1) {
  const tot = { kcal: 0, p: 0, c: 0, f: 0 };
  const unknown = [];
  for (const line of ingredientLines) {
    if (!line || !line.trim()) continue;
    if (/:\s*$/.test(line.trim())) continue; // section header like "For the sauce:"
    const p = parseIngredient(line);
    const food = matchFood(p.name);
    if (!food) { if (!TO_TASTE.test(line)) unknown.push(line); continue; }
    if (food.kcal === 0) continue;
    const g = toGrams(p, food);
    if (g == null) {
      if (food.cat === 'Spices' || TO_TASTE.test(line)) continue;
      unknown.push(line); continue;
    }
    const k = g / 100;
    tot.kcal += food.kcal * k; tot.p += food.p * k; tot.c += food.c * k; tot.f += food.f * k;
  }
  const s = Math.max(1, servings || 1);
  return {
    total: tot,
    perServing: { kcal: Math.round(tot.kcal / s), protein: Math.round(tot.p / s), carbs: Math.round(tot.c / s), fat: Math.round(tot.f / s) },
    unknown,
  };
}

export function foodCategory(name) {
  return matchFood(name)?.cat || 'Other';
}
