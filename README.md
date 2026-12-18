# Meal Planner

A weekly healthy-dinner planner for Android (phone or tablet). It works offline and keeps all data on the device.

## What it does
- **Plates**: each dinner is either a **whole meal** (chili, stir-fry with rice) or a **main + up to 2 sides**
  (starch, veg or salad). Every side can be swapped, chosen or removed on its own. Whole meals can get an optional side.
- **Make-ahead dressings**: salads use a batch dressing. The plan shows tablespoons per serving, and the
  **Make ahead** panel shows how much to make this week. Tick "already made" in Shopping to drop its ingredients.
- **Leftovers**: dinner is cooked with extra, and the whole plate (sides too) becomes the next day's lunch.
- **Calories**: lunch + dinner = your daily target. Your plate is scaled (0.5×–2×) to hit it.
- **Likes and dislikes**: list foods you dislike (never auto-planned) and like (planned more often). Use 👍/👎 on any
  recipe, or answer "How was it?" on past days.
- **Smarter shopping**: the generator prefers weeks that reuse fresh ingredients and use up whole packs
  (e.g. one pack of chicken thighs across two meals). The same protein appears at most twice a week. Strength: Settings → Shopping.
- **Library**: 193 mild, simple built-in recipes (106 dinners, 76 sides incl. 28 salads, 11 dressings), with no spicy heat and about 8 ingredients or fewer. Browse more from TheMealDB
  (healthy-ish and mild filter, you choose what to add). Import from any link (with the fetch helper) or paste text.
- **Backup**: Settings → Export/Import backup.

## Run it on your computer
```powershell
python -m http.server 8123 --directory meal-planner
```
Then open http://localhost:8123.

## Updating the GitHub Pages site
Upload the contents of this folder again (drag onto the repo's "Add file → Upload files" page, then Commit).
Files in this version: `index.html`, `sw.js`, `manifest.webmanifest`, `README.md`, `css/`, `icons/`, and `js/`,
including the new `js/library/` folder and `js/mealdb.js`. `js/samples.js` is no longer used, so you can delete it from the repo.
The `worker/` folder is not needed on GitHub.

The first time the phone opens the new version, it starts fresh: old recipes and plans are cleared and the new library loads.

## Fetch helper (makes "import from link" work on most sites)
Recipe sites block apps from reading their pages. This free Cloudflare Worker reads the page for you and returns
only the recipe data.
1. Create a free account at dash.cloudflare.com.
2. Go to **Workers & Pages → Create → Create Worker**, name it e.g. `meal-fetch`, and click **Deploy**.
3. Click **Edit code**, replace everything with the contents of `worker/fetch-helper.js`, and change the
   `ALLOWED_ORIGIN` line to your site, e.g. `https://yourname.github.io`, with no path and no trailing slash.
   Click **Deploy**.
4. Copy the worker address (like `https://meal-fetch.yourname.workers.dev`), paste it into the app under
   **Settings → Fetch helper**, tap **Test helper**, then **Save settings**.
Free tier: 100,000 requests a day, far more than you'll need.

## Files
- `js/app.js`: screens; `js/planner.js`: plates, generator, shopping overlap, shopping list
- `js/nutrition.js`: ingredient parser and calorie table; `js/importer.js`: link/paste import
- `js/mealdb.js`: TheMealDB browsing; `js/library/`: built-in recipes (bump `LIBRARY_VERSION` after edits)
- `js/db.js`: on-device storage; `sw.js`, `manifest.webmanifest`, `icons/`: offline + install
- `worker/fetch-helper.js`: the Cloudflare Worker
