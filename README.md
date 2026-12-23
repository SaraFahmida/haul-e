# Haul-E

Meal planning, groceries, kitchen inventory and a Gemini assistant with RAG. A university Generative AI group project (December 2026).

This complete version includes the confirmation fix, 3 source-checked NHS recipe adaptations and zero-shot/few-shot comparison controls.

## Run locally

Requirements: Node.js 22.12 or newer and npm.

```bash
npm ci
cp .env.example .env  # optional: configure your own Gemini API key for AI features
npm run dev
```

Open http://localhost:3000. Non-AI features work without a Gemini key; set your own key in the server-side .env to use AI chat, RAG, and generation. Never commit real API keys. See START-HERE.md for more information and the optional Mac launcher.

## Features and verification

Weekly Plan → Source-checked recipes: browse ingredients, steps and source links, then add to an empty compatible plan slot without an API request. Enable the relevant meal slot in Preferences first. Saved time, spice and restriction checks apply.

Weekly Plan → How this was made → Run zero-shot / few-shot comparison. Zero-shot has no worked examples; few-shot adds 3. The same fixed task, model, schema, retrieved context and validator apply. Neither condition uses a validation-repair retry. This live comparison consumes API quota. Open Exact prompts, outputs and validation evidence after the run. Synthetic examples are not live model results.

Commands: npm ci, npm run dev. Checks: npm run lint, npm test, npm run build.

Recipes: source-checked adaptations with original links and explicit changes, human sign-off pending. Source recipes retain their original unknown nutrition metadata; a separate MEXT/USDA calculation shows explicitly labelled ingredient-based estimates where matches exist. Full audit: RECIPE-SOURCES.json. RAG corpus: 20 entries, including these 3 recipes.

New: friendlier Home, mobile quick navigation, meal search, local recipe illustrations and a sourced Nutrition dashboard. Start with UPDATE-NOTES.md; source evidence and download instructions are in docs/nutrition/README.md.

## Attribution
This was developed as a university group project. Source recipe and nutrition attribution appears in RECIPE-SOURCES.json, the RAG corpus, and the nutrition documentation.


## Checks on the portfolio copy

The TypeScript check, 44 automated tests, and production build passed on the recovered source. Live Gemini calls were not performed. Optional source-data reproduction requires downloading the two original nutrition archives as documented.
