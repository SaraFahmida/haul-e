# Haul-E: friendlier interface + sourced nutrition

## What changed

- Home opens first: welcome panel, next action, meal previews and quick kitchen counts.
- Original local meal illustrations, clearer recipe cards and numbered cooking instructions.
- Meal search by name, cuisine or ingredient, plus existing day filters.
- Always-visible mobile Home / Plan / Groceries / Kitchen / Nutrition navigation.
- Dedicated Nutrition screen: energy, protein, carbohydrate, fat, fibre and sodium; whole plan, still-to-cook and prepared filters.
- Nutrition source, exact food codes and conversion assumptions can be expanded under every recipe.
- Ingredient-based estimates replace sample nutrition numbers on plan cards and summaries. Gemini's plan tool receives the same checked estimates when asked about current-plan nutrition.
- External Google font requests removed; the app uses system font fallbacks and original local artwork.

## What stays compatible

The browser storage key and schema are unchanged. Existing preferences, plans, purchases, lots, cooking history, leftovers and chat history remain supported. Back up browser data via Privacy & Settings before any update. Use the same browser and http://localhost:3000 to keep the same browser storage. Browser data is not inside the ZIP.

The RAG reference corpus, AI proposal confirmation, inventory arithmetic and undo safeguards remain. No supermarket maps, new paid APIs, unverified price comparison, automatic stock buying or fake popularity counts were imported.

## Limits

Only 42 curated ingredient IDs currently have nutrition matches. Unmatched ingredients and unsupported units are visible as missing. Some varieties and household weights are approximate; numbers are estimates, not nutrition guarantees. See docs/nutrition/README.md for the data source and evidence audit.

The nutrition dashboard and static illustrations need no AI tokens. AI chat and AI plan generation still need a working Gemini key and available quota.

## Start on a Mac

1. Stop the old server with Control+C in its Terminal. Keep its folder as a backup.
2. Extract this ZIP into Downloads. Keep the new folder named HaulE-Friendly.
3. With Node.js 22.12+ installed, run:

```
cd "$HOME/Downloads/HaulE-Friendly"
bash Run-Haul-E.command
```

The launcher can reuse a key from Downloads/HaulE-Local or Downloads/HaulE on your computer. Otherwise it prompts for your key. No private API key or browser data is included in this ZIP.

Keep Terminal open. Open http://localhost:3000. Nutrition is in the sidebar or bottom navigation. Under a recipe, expand “Sources, food matches & assumptions” to show the professor the evidence.

## Cleaner display update

Repeated recipe-origin badges are removed from meal cards and the recipe header. Origin information is still available under About this recipe. Plan provenance and catalogue notes are collapsed under Plan details & sources / About this plan, in neutral styling. Non-blocking meal-coverage copy is neutral. Actual errors, stock shortages, dietary checks and confirmation safeguards remain visible.
