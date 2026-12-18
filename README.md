# Meal Planner

A weekly healthy-dinner planner that runs on an Android phone or tablet, works offline, and keeps all data on the device.

## What it does
- **Recipes**: browse by cuisine, search, favorite, add your own, or import from a link or pasted text.
  Calories and macros are estimated from the ingredient list (USDA-based table in `js/nutrition.js`), or you can type them.
- **Weekly plan**: 7 dinners. Each dinner is cooked with extra, and one portion becomes the next day's lunch.
  Lunch + dinner = your daily calorie target. Your portion size is scaled (0.5×–2×, configurable) to hit it.
- **Generate**: fills the week, mixing cuisines, avoiding repeats and last week's dinners, and preferring favorites. Lock meals to keep them, swap single days, or choose any recipe.
- **Shopping list**: built from the week, scaled for everyone at dinner plus leftovers, with checkboxes, extras and Share.
- **Backup**: Settings → Export/Import backup (one JSON file). Use it to move data between devices.
- **Share to app**: once installed, use Chrome's Share → Meal Planner on a recipe page to import it.

## Run it on your computer
```powershell
python -m http.server 8123 --directory meal-planner
```
Then open http://localhost:8123.

## Put it on your Android phone
Installing it and using it offline need the files served over **HTTPS**. Any free static host works, for example:
1. **Netlify Drop**: go to app.netlify.com/drop and drag the `meal-planner` folder onto the page. You get an https link.
2. **GitHub Pages**: push this folder to a repo, then turn on Pages in the repo settings.

On the phone, open the link in **Chrome**, then go to menu ⋮ → **Add to Home screen / Install app**. After that it runs from the home screen with no internet.
The host only serves the app's files. Your recipes and plans never leave the phone.

## Files
- `index.html`, `css/app.css`: page and styles
- `js/app.js`: screens and navigation
- `js/planner.js`: week logic, portion sizing, generator, shopping list
- `js/nutrition.js`: ingredient parser and calorie estimator
- `js/importer.js`: link and paste import (schema.org Recipe data)
- `js/samples.js`: 24 starter recipes (removable in Settings)
- `js/db.js`: on-device storage (IndexedDB)
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and install
