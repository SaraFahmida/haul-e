# Haul-E

**[Open the live demo](https://haul-e-shara.convivialfoxglove2.chatgpt.site)** — Browser demo: meal planning, grocery lists, inventory and nutrition; live AI disabled.

A personal meal-planning and kitchen-inventory application developed for a university Generative AI course (December 2026). Haul-E combines deterministic inventory operations with optional AI-assisted planning and a retrieval-augmented assistant.

## Features

- **Weekly planning:** household preferences, meal scheduling, sample plans, and optional AI-generated plans.
- **Groceries and inventory:** calculate ingredient shortages, manage stock and leftovers, and record shopping and cooking activity.
- **AI assistant:** Gemini-powered chat and retrieval-augmented generation (RAG) over a 20-entry reference corpus; inventory changes require confirmation.
- **Source-checked recipes:** three attributed NHS recipe adaptations with source links and explicit changes. Browse and add compatible recipes to a plan without an AI request.
- **Nutrition estimates:** ingredient-based calculations using selected MEXT and USDA food-composition values, with data coverage and assumptions clearly labeled.
- **Prompt comparison:** run zero-shot and few-shot experiments using the same task, model, retrieved context, schema, and validation criteria.

## Technology

React, TypeScript, Vite, Tailwind CSS, Express, Gemini API and browser-local persistence. Secrets stay in the server-side environment. Inventory logic and nutrition calculations are separate from AI-generated output.

## Run locally

Requirements: Node.js 22.12 or newer and npm.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Non-AI features work without an API key. For AI chat and generation, copy `.env.example` to `.env` and set your **own** Gemini API key before starting the server. Do not commit real keys. See [START-HERE.md](START-HERE.md) for the walkthrough and optional Mac launcher.

## Verification

```bash
npm run lint
npm test
npm run build
```

The TypeScript check, all 44 automated tests, and production build passed. Tests use mocked Gemini responses; live provider availability was not tested. AI outputs require review, and ingredient-based nutrition values are estimates rather than medical advice.

## Source documentation

- [RAG implementation](WHERE-IS-RAG.md)
- [Recipe source audit](RECIPE-SOURCES.json)
- [Nutrition evidence and reproduction instructions](docs/nutrition/README.md)
- [Verification details](VERIFICATION.md)

Source recipe and nutrition attribution is retained in the source registry and documentation. The original nutrition archives are not bundled; the optional source-data audit can be reproduced by downloading them from the cited sources.
