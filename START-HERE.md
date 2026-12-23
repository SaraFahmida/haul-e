# Start Haul-E on your Mac

This version adds a friendlier interface and sourced nutrition estimates. Your existing RAG, confirmations, inventory, cooking history and undo features are retained.

## Open the app

1. Install Node.js 22.12 or newer if needed.
2. Stop the older running app: click its Terminal and press Control+C. Keep its folder as a backup.
3. Clone the repository or download and extract it. Move to the project directory.
4. In a fresh Terminal window, run:

```
cd /path/to/haul-e
bash Run-Haul-E.command
```

The launcher installs dependencies and opens http://localhost:3000. Keep Terminal open while using the app. If the browser does not open, enter that address yourself.

API settings can be reused from your previous Downloads/HaulE-Local or Downloads/HaulE folder. Otherwise enter your Gemini key at the hidden prompt, or press Return to use non-AI features. No API key is included in this ZIP. Other users can use their own key; API usage belongs to the associated project.

Use the same browser and http://localhost:3000 to access existing browser data. Export a backup under Privacy & Settings before updating. Your browser data is not stored in this ZIP, and other users will not automatically see your kitchen inventory.

## Try the interface

- Home: overview, next step, meal previews and kitchen counts.
- Preferences → Weekly Plan: save household choices, load a sample week without tokens, or generate an AI plan.
- Search the planned meals by dish, cuisine or ingredient. Open View recipe for ingredients, numbered steps and nutrition.
- Groceries: review shortages and confirm actual purchases.
- Cook: confirm cooking to deduct stock; undo remains available where supported.
- My Kitchen: stock, leftovers and shopping history.
- Nutrition: recipe estimates for the whole plan, meals still to cook or prepared meals. Expand Sources, food matches & assumptions under a recipe for evidence.
- Ask Haul-E: RAG questions and change proposals. Inventory changes require Confirm on the proposal card.

Nutrition uses 41 MEXT ingredient matches and 1 USDA mustard-oil match. Missing matches stay unavailable; partial values are clearly labelled. Food varieties, brands and portion assumptions affect estimates. Nutrition browsing uses no AI tokens. AI chat and plan generation require a working key, internet and available Gemini quota.

## Technical documentation

- Nutrition: docs/nutrition/README.md and links to the original MEXT workbook / USDA archive.
- RAG: server/rag/corpusData.ts and server/rag/vectorStore.ts (20 reference entries).
- Structured source-checked recipes: src/knowledge-base/sourceRecipes.ts.
- Prompt examples: src/knowledge-base/promptExamples.ts; planner prompt versions: server/planner/promptVersions.ts.
- Validation: TEST-RESULTS.txt and VERIFICATION.md. Tests use mocked Gemini; they do not guarantee live API availability.

See UPDATE-NOTES.md for a concise change list. The application requires Node.js; Python is only needed if you independently run the optional source-workbook audit.
