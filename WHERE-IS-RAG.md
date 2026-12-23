# Where to find the knowledge base and RAG

Start in the HaulE-Friendly project folder.

| What to show | Finder path | Purpose |
|---|---|---|
| Reference knowledge base | server → rag → corpusData.ts | Curated reference entries: source text, document IDs, categories, titles, publishers and URLs. The original 17 entries plus 3 NHS recipe entries make 20. |
| RAG retrieval | server → rag → vectorStore.ts | Embeds the references and query, compares vectors and returns relevant source entries. |
| Agent's search tool | server → chat → chatTools.ts | The search_knowledge_base tool calls retrieval and returns evidence to the assistant. |
| Answer generation | server → chat → chatService.ts | Gemini tool loop and rules for using retrieved evidence in the response. |
| Structured recipes | src → knowledge-base → sourceRecipes.ts | Three source-checked NHS recipe adaptations with ingredients, steps and provenance. |
| Recipe structure / checks | src → knowledge-base → types.ts, validator.ts, registry.ts | Recipe schema, validation and registration. |
| Nutrition data | src → data → nutritionFoods.json | Separate MEXT / USDA ingredient values, food codes and source metadata; not the RAG corpus. |
| Original nutrition evidence | docs → nutrition | MEXT workbook, USDA archive and explanation of calculations and assumptions. |

The knowledge base is the information. RAG is the process that retrieves relevant information and passes it to Gemini when answering.

Professor demonstration: open Ask Haul-E, ask a food-safety question, then expand Agent activity to show search_knowledge_base and inspect the cited sources. Source links alone are not proof of retrieval; the tool activity and retrieved source text show what was used.

## Opening code on a Mac

macOS may associate .ts with QuickTime video files. Do not rename working source files. Right-click the file → Open With → TextEdit. If TextEdit is not listed: Other → Enable All Applications → TextEdit. A code editor such as VS Code also works.

For an easier read-only view of the reference entries, open docs → rag → RAG-Reference-Entries.txt. It exports the same 20 records and can be opened as ordinary text. The running code remains in server/rag.
