import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SOURCE_CHECKED_RECIPES,SOURCE_PLANNABLE_RECIPES} from '../src/knowledge-base/sourceRecipes.ts';
import {FEW_SHOT_EXAMPLES} from '../src/knowledge-base/promptExamples.ts';
import {buildVerifiedRecipeLookup} from '../src/knowledge-base/registry.ts';
import {buildIngredientLookup,buildRecipeLookup} from '../src/domain/catalogue.ts';
import {createInitialState,exportStateToJson,importStateFromJson} from '../src/domain/storage.ts';
import {planSourceRecipe} from '../src/domain/sourcePlanning.ts';
import {SourceRecipeLibrary} from '../src/components/SourceRecipeLibrary.tsx';
import {buildPlannerPrompt} from '../server/planner/promptVersions.ts';
import {runPromptComparison,__setGenerateJsonForTesting} from '../server/planner/plannerService.ts';
import {getCorpusSummaryByCategory,retrieveTopK,__setEmbedFnForTesting} from '../server/rag/vectorStore.ts';
import {validateAiWeeklyPlanResponse} from '../server/planner/plannerValidator.ts';

test('3 source-checked records have valid ingredients, honest nutrition/review status, and linked RAG entries',()=>{
 const {lookup,validation}=buildVerifiedRecipeLookup(); assert.equal(validation.valid,true,JSON.stringify(validation)); assert.equal(lookup.size,3);
 const summary=getCorpusSummaryByCategory();assert.equal(summary.totalDocuments,20);assert.equal(summary.counts.A_RECIPE,10);
 for(const r of SOURCE_CHECKED_RECIPES){
  assert.equal(r.provenance.reviewStatus,'source_checked');assert.match(r.provenance.verifiedBy ?? '',/human sign-off pending/);
  assert.equal(r.nutrition?.calories,null);assert.equal(r.nutrition?.status,'unknown');
  assert.ok(summary.documents.some(d=>d.docId===r.id&&d.url===r.source.url));
  for(const i of r.ingredients)assert.ok(buildIngredientLookup().has(i.ingredientId));
 }
 assert.equal(buildIngredientLookup().get('milk_1_percent')?.canonicalUnit,'ml');
});

test('Source recipe can be planned without AI, survives export, respects restrictions, and never replaces existing meals',()=>{
 const s=createInitialState();s.preferences={...s.preferences,saved:true,plannedDays:1,mealCoverage:['Breakfast','Lunch','Dinner'],spiceLevel:'Hot'};
 const r=planSourceRecipe(s,SOURCE_PLANNABLE_RECIPES[0].id,'source_test');assert.ok(r.ok);if(!r.ok)return;
 assert.equal(s.plannedEvents.length,0);assert.equal(r.state.plannedEvents.length,1);assert.deepEqual(r.state.lots,s.lots);
 assert.ok(buildRecipeLookup().has(r.state.plannedEvents[0].recipeId));
 const imported=importStateFromJson(exportStateToJson(r.state));assert.ok(imported.ok);
 const full=planSourceRecipe(r.state,SOURCE_PLANNABLE_RECIPES[0].id,'source_second');assert.equal(full.ok,false);assert.equal(r.state.plannedEvents.length,1);
 const dairyFree={...s,preferences:{...s.preferences,dietaryRestrictions:['Dairy-free']}};
 assert.equal(planSourceRecipe(dairyFree,SOURCE_PLANNABLE_RECIPES[0].id,'blocked').ok,false);
 const vegan={...s,preferences:{...s.preferences,dietaryRestrictions:['Vegan']}};
 assert.equal(planSourceRecipe(vegan,SOURCE_PLANNABLE_RECIPES[1].id,'blocked').ok,false);
 const html=renderToStaticMarkup(<SourceRecipeLibrary onPlanRecipe={()=>({ok:true})}/>);assert.match(html,/Ingredients and steps/);assert.match(html,/nhs.uk/);assert.match(html,/Add Traffic light omelettes to plan/);
});

test('Zero-shot has no demonstrations; few-shot adds 3 valid synthetic examples to the identical actual request',()=>{
 const s=createInitialState();const ctx={preferences:s.preferences,availableIngredients:[...buildIngredientLookup().values()],availableStock:[],reservedCookedSlots:[],retrievedDocs:[]};
 const z=buildPlannerPrompt('final',ctx),f=buildPlannerPrompt('few_shot',ctx);
 assert.equal(z.systemInstruction,f.systemInstruction);assert.ok(!z.userPrompt.includes('EXAMPLE 1 INPUT'));assert.ok(f.userPrompt.endsWith(z.userPrompt));
 assert.equal((f.userPrompt.match(/EXAMPLE \d INPUT/g)||[]).length,3);
 for(const e of FEW_SHOT_EXAMPLES){
  const recipe=e.output.recipes[0];const prefs={...s.preferences,saved:true,cuisines:[recipe.cuisine as 'Mexican'],plannedDays:1,mealCoverage:[recipe.mealSlot as 'Dinner'],maxCookingMinutes:30,spiceLevel:'Mild' as const};
  const v=validateAiWeeklyPlanResponse(e.output,{preferences:prefs,existingCustomIngredients:[],reservedCookedSlots:[],retrievedDocs:[]});assert.ok(v.ok,JSON.stringify(v));
 }
});

test('Controlled shot comparison records prompts/raw outputs and does not repair either result (mocked Gemini)',async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'haul-shots-'));let calls=0;
 __setEmbedFnForTesting(async texts=>texts.map(t=>[/panjabi/i.test(t)?1:0.01,1]),{cachePath:path.join(tmp,'index.json'),useDiskCache:true});
 __setGenerateJsonForTesting(async()=>{calls++;return {data:{recipes:[],schedule:[]},usageMetadata:null};});
 try{
  const result=await runPromptComparison('shots');assert.equal(calls,2);assert.equal(result.versions.length,2);
  assert.deepEqual(result.versions.map(v=>v.exampleCount),[0,3]);assert.ok(result.versions.every(v=>!v.repairNeeded&&v.rawOutputs?.length===1));
  assert.equal(result.versions[0].promptText?.systemInstruction,result.versions[1].promptText?.systemInstruction);
  const hits=await retrieveTopK('Panjabi dhal',{topK:3,categories:['A_RECIPE']});assert.ok(hits.some(d=>d.docId==='src_nhs_panjabi_dhal'));
 }finally{__setGenerateJsonForTesting(null);__setEmbedFnForTesting(null);await fs.rm(tmp,{recursive:true,force:true});}
});
