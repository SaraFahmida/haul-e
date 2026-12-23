import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {estimateRecipeNutrition, NUTRITION_SOURCE, NUTRITION_FOODS} from '../src/domain/nutrition.ts';
import {buildRecipeLookup} from '../src/domain/catalogue.ts';
import {createInitialState} from '../src/domain/storage.ts';
import {NutritionView} from '../src/components/NutritionView.tsx';
import {RecipeNutrition} from '../src/components/RecipeNutrition.tsx';
import type {DemoRecipe} from '../src/domain/types.ts';
const base = [...buildRecipeLookup().values()][0];
const recipe = (ingredients: DemoRecipe['ingredients'], servings=2): DemoRecipe => ({...base, id:'test', baseServings:servings, ingredients, nutritionPerServing:{calories:99999, proteinG:99999,carbsG:99999,fatG:99999}});

test('MEXT estimate scales actual ingredient grams and servings, never trusts sample/AI nutrition',()=>{
 const r=estimateRecipeNutrition(recipe([{ingredientId:'basmati_rice',quantity:200,unit:'g'}]));
 assert.equal(r.status,'estimated'); assert.equal(r.perServing.calories,347); assert.equal(r.perServing.proteinG,7.4);
 const kg=estimateRecipeNutrition(recipe([{ingredientId:'basmati_rice',quantity:0.2,unit:'kg'}]));
 assert.deepEqual(kg.perServing,r.perServing);
});
test('Unknown ingredients/units never become zero or a full calorie total',()=>{
 const p=estimateRecipeNutrition(recipe([{ingredientId:'basmati_rice',quantity:200,unit:'g'},{ingredientId:'brand_new_food',quantity:100,unit:'g'}]));
 assert.equal(p.status,'partial');assert.equal(p.perServing.calories,null);assert.equal(p.knownSubtotalPerServing.calories,347);
 assert.equal(p.matchedCount,1);assert.equal(p.totalCount,2);
 const bad=estimateRecipeNutrition(recipe([{ingredientId:'basmati_rice',quantity:200,unit:'ml'}]));
 assert.equal(bad.status,'unavailable'); assert.equal(bad.perServing.calories,null);
});
test('Volume and count conversions are explicit assumptions, not hidden equivalence',()=>{
 const oil=estimateRecipeNutrition(recipe([{ingredientId:'olive_oil',quantity:10,unit:'ml'}],1));
 assert.ok(Math.abs(oil.ingredients[0].grams!-9.2)<1e-10);assert.match(oil.ingredients[0].food!.assumptionNote,/0.92/);
 const egg=estimateRecipeNutrition(recipe([{ingredientId:'eggs',quantity:2,unit:'count'}],1));
 assert.equal(egg.ingredients[0].grams,100);assert.match(egg.ingredients[0].food!.assumptionNote,/50 g/);
});
test('Missing source nutrient cells and invalid servings remain unavailable',()=>{
 const r=estimateRecipeNutrition(recipe([{ingredientId:'red_lentils',quantity:100,unit:'g'}],1));
 assert.equal(r.perServing.sodiumMg,null);assert.equal(r.status,'estimated');
 assert.equal(estimateRecipeNutrition(recipe([{ingredientId:'eggs',quantity:2,unit:'count'}],0)).status,'unavailable');
});
test('Every nutrition mapping has a real source code, traceable identity and numeric nonnegative macros',()=>{
 assert.match(NUTRITION_SOURCE.url,/mext.go.jp/);assert.equal(Object.keys(NUTRITION_FOODS).length,42);
 for(const food of Object.values(NUTRITION_FOODS)){
  assert.match(food.foodCode,/^\d{5}$/);assert.ok(food.originalFoodName);assert.ok(food.gramsPerUnit>0);
  for(const n of Object.values(food.per100g))assert.ok(n===null||Number.isFinite(n)&&n>=0);
 }
});
test('Nutrition screen does not call APIs or mutate stock; incomplete recipes excluded from totals',()=>{
 const state=createInitialState();state.generatedRecipes=[recipe([{ingredientId:'unknown',quantity:1,unit:'g'}])];
 state.plannedEvents=[{id:'event',recipeId:'test',dayIndex:0,dayLabel:'Monday',mealSlot:'Dinner',plannedServings:2,status:'planned'}];
 const before=JSON.stringify(state);const html=renderToStaticMarkup(<NutritionView state={state} onGoToPlan={()=>{}}/>);
 assert.match(html,/0\/1 meals have every listed ingredient matched/);assert.match(html,/No checked food-composition match/);assert.match(html,/mext.go.jp/);assert.equal(JSON.stringify(state),before);
});
test('Recipe view exposes the exact food code, calculation basis and conversion assumptions',()=>{
 const html=renderToStaticMarkup(<RecipeNutrition recipe={recipe([{ingredientId:'eggs',quantity:2,unit:'count'}])}/>);
 assert.match(html,/12004/);assert.match(html,/Assumed 50 g/);assert.match(html,/Per 100 g/);assert.match(html,/not measured intake/);
});

test('Chat weekly-plan tool exposes the same sourced nutrition and never sample/AI calorie values',async()=>{
 const {executeChatTool}=await import('../server/chat/chatTools.ts');
 const state=createInitialState();state.generatedRecipes=[recipe([{ingredientId:'basmati_rice',quantity:200,unit:'g'}])];
 state.plannedEvents=[{id:'event',recipeId:'test',dayIndex:0,dayLabel:'Monday',mealSlot:'Dinner',plannedServings:2,status:'planned'}];
 const before=JSON.stringify(state);
 const result=await executeChatTool('get_weekly_plan',{},'test',{stateSnapshot:state,currentLocalDate:'2026-12-08',timeZone:'Asia/Tokyo',citedDocsMap:new Map(),collectedProposals:[],usedInventoryTool:false,usedKbTool:false});
 const serialized=JSON.stringify(result.response);
 assert.ok(result.ok);assert.match(serialized,/MEXT/);assert.match(serialized,/"calories":347/);assert.ok(!serialized.includes('99999'));assert.equal(JSON.stringify(state),before);
});

test('User can open Nutrition from Home without AI calls or changing existing saved inventory',async()=>{
 const {JSDOM}=await import('jsdom');
 const {act}=await import('react');
 const {createRoot}=await import('react-dom/client');
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000'});
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement}))Object.defineProperty(globalThis,key,{value,configurable:true});
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;dom.window.scrollTo=()=>{};
 const {LOCAL_STORAGE_KEY}=await import('../src/domain/storage.ts');
 const state=createInitialState();dom.window.localStorage.setItem(LOCAL_STORAGE_KEY,JSON.stringify(state));
 const {default:App}=await import('../src/App.tsx');
 const root=createRoot(dom.window.document.getElementById('root')!);
 try {
  await act(async()=>root.render(<App/>));
  assert.match(dom.window.document.querySelector('h1')!.textContent!,/Welcome to Haul-E/);
  const button=[...dom.window.document.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Nutrition')!;
  assert.ok(button);await act(async()=>button.click());
  assert.equal(dom.window.document.querySelector('h1')!.textContent,'Nutrition');
  assert.match(dom.window.document.body.textContent!,/Your meals will appear here/);
  assert.match(dom.window.document.body.textContent!,/MEXT/);
  const saved=JSON.parse(dom.window.localStorage.getItem(LOCAL_STORAGE_KEY)!);assert.deepEqual(saved.lots,state.lots);assert.deepEqual(saved.plannedEvents,state.plannedEvents);
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
