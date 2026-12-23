import { SOURCE_CHECKED_RECIPES, SOURCE_RECIPE_INGREDIENTS } from '../../src/knowledge-base/sourceRecipes.ts';
import { SAMPLE_INGREDIENTS } from '../../src/domain/catalogue.ts';
import type { CorpusDocumentRecord } from '../../src/domain/aiTypes.ts';

/**
 * Curated 4-category reference corpus built strictly from directly fetched & inspected HTTP-200 pages.
 * - No fabricated URLs, no scraped comments/ads/navigation boilerplate.
 * - Recipes from external public sources remain separate from the user's personal inventory
 *   and are flagged pending_review where human unit/nutrition verification is incomplete.
 */
export const RAG_CORPUS_DOCUMENTS: CorpusDocumentRecord[] = [
  // =========================================================================
  // CATEGORY A: RECIPES
  // =========================================================================
  {
    docId: 'kb_recipe_burrito_bowls',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Burrito Bowls',
    publisher: 'Nutrition.gov (University of Minnesota Extension)',
    url: 'https://www.nutrition.gov/recipes/burrito-bowls',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. federal/extension public recipe resource (Nutrition.gov).',
    statusNote:
      'pending_review: Source uses cup/tablespoon measures without gram conversion and omits nutrition facts.',
    cuisineTags: ['Mexican', 'Latin American'],
    content: [
      'Recipe: Burrito Bowls (Source: Nutrition.gov / University of Minnesota Extension).',
      'Yield: 6 servings (about 1 cup each).',
      'Ingredients: cooked brown or white rice, fresh lime juice, chopped fresh cilantro, rinsed drained black beans, chopped bell pepper, chopped onion, corn kernels, salsa, shredded cheese, optional jalapeno and avocado.',
      'Preparation: Toss warm rice with lime juice and cilantro. Layer rice, black beans, bell pepper, onion, corn, salsa, and shredded cheese into bowls; add jalapeno or avocado if desired.',
      'Nutrition note: Nutrition data not provided in source page (unknown).',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_fried_rice',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Fried Rice',
    publisher: 'Nutrition.gov (Virginia Cooperative Extension)',
    url: 'https://www.nutrition.gov/recipes/fried-rice',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. federal/extension public recipe resource (Nutrition.gov).',
    statusNote:
      'pending_review: Source uses cup/tablespoon volume measures and omits nutrition facts.',
    cuisineTags: ['Chinese', 'Asian'],
    content: [
      'Recipe: Fried Rice (Source: Nutrition.gov / Virginia Cooperative Extension).',
      'Yield: 4 servings. Prep time: 10 minutes. Cook time: 30 minutes.',
      'Ingredients: cooked cold brown or white rice, vegetable oil, diced carrots, frozen peas or corn, chopped green onions, beaten eggs, reduced-sodium soy sauce.',
      'Preparation: Heat oil in skillet, cook carrots and vegetables until tender, push aside and scramble eggs, stir in cold cooked rice and soy sauce until heated through.',
      'Nutrition note: Nutrition data omitted on source page (unknown).',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_chicken_creole',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Chicken Creole',
    publisher: 'Nutrition.gov (USDA Agricultural Research Service)',
    url: 'https://www.nutrition.gov/recipes/chicken-creole',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'USDA ARS public domain nutrition recipe.',
    statusNote: 'pending_review: Source omits nutrition breakdown.',
    cuisineTags: ['Other', 'American'],
    content: [
      'Recipe: Chicken Creole (Source: Nutrition.gov / USDA ARS).',
      'Yield: 6 servings. Cook time: 1 hour 5 minutes.',
      'Ingredients: skinless chicken breast halves, diced tomatoes, chili sauce, chopped green bell pepper, sliced celery, chopped onion, minced garlic, parsley, dash cayenne pepper.',
      'Preparation: Simmer tomatoes, chili sauce, bell pepper, celery, onion, garlic, and seasoning; place chicken in baking pan, pour sauce over chicken, cover and bake until poultry reaches 165F internal temperature.',
      'Nutrition note: Nutrition breakdown omitted in source page (unknown).',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_lentil_taco_filling',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Lentil Taco Filling',
    publisher: 'Food Hero (Oregon State University Extension Service)',
    url: 'https://foodhero.org/recipes/lentil-taco-filling',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'OSU Extension / SNAP-Ed public educational recipe.',
    statusNote: 'pending_review: Volume-only cup yield and metric weights not published on source.',
    cuisineTags: ['Mexican', 'Vegetarian'],
    content: [
      'Recipe: Lentil Taco Filling (Source: Food Hero / OSU Extension).',
      'Yield: about 2 cups. Prep time: 10 minutes. Cook time: 30 minutes.',
      'Ingredients: dry brown or green lentils, diced onion, taco seasoning or chili spices, water or low-sodium broth.',
      'Preparation: Rinse lentils, combine with onion, spices, and liquid in saucepan; bring to a boil, reduce heat, cover, and simmer about 25-30 minutes until lentils are tender and liquid is absorbed.',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_fish_tacos',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Fish Tacos',
    publisher: 'MedlinePlus / Food Hero (Oregon State University Extension)',
    url: 'https://medlineplus.gov/recipes/fish-tacos/',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. National Library of Medicine MedlinePlus public health recipe.',
    statusNote: 'verified_source_nutrition: Nutrition published on MedlinePlus per 1-taco serving.',
    cuisineTags: ['Mexican', 'Seafood'],
    content: [
      'Recipe: Fish Tacos (Source: MedlinePlus / Food Hero).',
      'Yield: 8 servings (1 taco per serving). Prep time: 20 minutes. Cook time: 20 minutes.',
      'Ingredients: cod or white fish fillets (1 pound), lime juice, chili powder, cumin, corn tortillas, shredded green cabbage, plain yogurt or light dressing, fresh cilantro, salsa.',
      'Preparation: Season fish fillets with lime juice, chili powder, and cumin; bake or pan-cook until fish flakes easily and reaches 145F internal temperature. Serve in warmed corn tortillas topped with cabbage slaw, cilantro, and salsa.',
      'Food safety guidance: Refrigerate leftovers within 2 hours.',
      'Source nutrition per 1 taco: 190 kcal calories, 21g protein, 20g total carbohydrate, 2.5g total fat.',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_chicken_and_rice',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Chicken and Rice',
    publisher: 'MedlinePlus / National Heart, Lung, and Blood Institute (NHLBI)',
    url: 'https://medlineplus.gov/recipes/chicken-and-rice/',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'NIH MedlinePlus / NHLBI public educational recipe.',
    statusNote:
      'partial_source_nutrition: Source reports 448 kcal and 7g total fat per serving; protein and carbohydrate omitted.',
    cuisineTags: ['Mixed', 'Other'],
    content: [
      'Recipe: Chicken and Rice (Source: MedlinePlus / NHLBI).',
      'Yield: 6 servings. Prep time: 15 minutes. Cook time: 1 hour 15 minutes.',
      'Ingredients: boneless skinless chicken breast, rice, chopped onion, chopped bell pepper, garlic, oil, low-sodium broth, mild herbs/spices.',
      'Preparation: Saute onion, bell pepper, and garlic in oil; stir in rice, liquid, and chicken pieces; cover and simmer or bake until rice is tender and chicken reaches safe internal temperature.',
      'Source nutrition per serving (partial): 448 kcal calories, 7g total fat (protein and carbs not listed in source).',
    ].join(' '),
  },
  {
    docId: 'kb_recipe_kale_cranberry_stir_fry',
    category: 'A_RECIPE',
    categoryLabel: 'Recipe Reference',
    title: 'Kale and Cranberry Stir-Fry',
    publisher: 'MedlinePlus / Food Hero (Oregon State University Extension)',
    url: 'https://medlineplus.gov/recipes/kale-and-cranberry-stir-fry/',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. National Library of Medicine MedlinePlus public health recipe.',
    statusNote: 'verified_source_nutrition: Nutrition published per 3/4 cup serving.',
    cuisineTags: ['Mixed', 'Vegetarian', 'Quick'],
    content: [
      'Recipe: Kale and Cranberry Stir-Fry (Source: MedlinePlus / Food Hero).',
      'Yield: 6 servings (3/4 cup each). Total time: 15 minutes.',
      'Ingredients: chopped fresh kale leaves, dried cranberries, vegetable oil, garlic, fresh ginger or vinegar splash.',
      'Preparation: Heat oil in skillet, stir-fry garlic and chopped kale 5-7 minutes until bright green and tender, toss with dried cranberries until warmed.',
      'Source nutrition per 3/4 cup serving: 60 kcal calories, 3g protein, 12g total carbohydrate, 1.5g total fat.',
    ].join(' '),
  },

  // =========================================================================
  // CATEGORY B: FOOD STORAGE, THAWING, FREEZING, LEFTOVERS & REHEATING
  // =========================================================================
  {
    docId: 'kb_safety_medlineplus_ency',
    category: 'B_FOOD_SAFETY',
    categoryLabel: 'Food Safety & Temperatures',
    title: 'Food safety (MedlinePlus Medical Encyclopedia)',
    publisher: 'U.S. National Library of Medicine / NIH',
    url: 'https://medlineplus.gov/ency/article/002434.htm',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. Government / NIH public medical reference.',
    content: [
      'Food Safety Cooking and Handling Temperatures (MedlinePlus NIH):',
      'Clean & Separate: Wash hands with warm soapy water for 20 seconds before handling food; use separate cutting boards and plates for raw meat, poultry, and seafood.',
      'Safe Cooking Internal Temperatures (food thermometer): Cook all poultry (whole or ground chicken/turkey), ground meats, and stuffed meats to at least 165F (74C). Cook seafood, beef/lamb/veal steaks, chops, and roasts to at least 145F (63C).',
      'Thawing: Thaw meat, poultry, and fish in the refrigerator, in cool running water, or in the microwave (cook immediately after microwave thawing). Never thaw frozen meat on the kitchen counter.',
      'Leftovers & Reheating: Refrigerate leftovers within 2 hours in wide flat containers so they cool quickly. Reheat leftovers to at least 165F (74C). Do not eat moldy food or cut mold off soft foods.',
    ].join(' '),
  },
  {
    docId: 'kb_safety_ndsu_freezer',
    category: 'B_FOOD_SAFETY',
    categoryLabel: 'Freezing & Thawing Guide',
    title: 'Questions and Answers About Storing Food in the Freezer (FN1465)',
    publisher: 'North Dakota State University Extension (USDA-CSREES supported)',
    url: 'https://www.ndsu.edu/agriculture/extension/publications/questions-and-answers-about-storing-food-freezer',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Land-grant university extension educational publication.',
    content: [
      'Safe Defrosting & Freezer Storage (NDSU Extension FN1465):',
      'Keep freezer temperature at 0F (-18C) or lower.',
      'Three safe ways to thaw frozen chicken, meat, or seafood:',
      '1) Refrigerator thawing (slowest, keeps food out of danger zone): allow about overnight for 1 pound or 24 hours per 4-5 pounds on a tray on the bottom shelf.',
      '2) Cold water thawing (quickest non-microwave method): place frozen chicken or meat in a leak-proof sealed plastic bag and submerge completely in cold tap water. Change the cold water every 30 minutes so it stays cold until thawed. Cook immediately after thawing.',
      '3) Microwave thawing (fastest for small portions): use microwave defrost setting and cook the food immediately afterward because portions may begin cooking in the danger zone.',
      'Never thaw chicken or meat on the counter or in hot water. You can also cook chicken or meat directly from frozen, allowing roughly 1.5 times the normal cooking time.',
      'Refreezing is safe if the food was thawed in the refrigerator and not held above 40F; if thawed in cold water or microwave, cook before refreezing.',
      'Freezer quality guidelines at 0F: uncooked chicken pieces 9 months, whole poultry 12 months, cooked poultry 4 months, cooked meat casseroles 2-3 months.',
    ].join(' '),
  },
  {
    docId: 'kb_safety_ndsu_refrigerator',
    category: 'B_FOOD_SAFETY',
    categoryLabel: 'Refrigerator & Leftovers Guide',
    title: 'Questions and Answers About Storing Food in the Refrigerator (FN1466)',
    publisher: 'North Dakota State University Extension (USDA-CSREES supported)',
    url: 'https://www.ndsu.edu/agriculture/extension/publications/questions-and-answers-about-storing-food-refrigerator',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Land-grant university extension educational publication.',
    content: [
      'Refrigerator Storage & Leftover Safety (NDSU Extension FN1466):',
      'Keep refrigerator temperature at 40F (5C) or below. The bacterial danger zone is between 40F and 140F (5C to 60C).',
      'Two-Hour Rule: Refrigerate perishable cooked food and leftovers within 2 hours of cooking (or within 1 hour if room/ambient temperature is 90F/32C or hotter).',
      'Cooling Large Pots: Divide big pots of curry, soup, dal, or stew into shallow covered containers (about 2 inches deep) or chill in an ice-water bath so the center cools rapidly.',
      'Leftover Storage Limit: Eat refrigerated cooked leftovers within 3 to 4 days; freeze portions for longer storage.',
      'Reheating Leftovers: Reheat solid leftovers to an internal temperature of 165F (74C), and bring soups, sauces, and gravies to a rolling boil before serving.',
    ].join(' '),
  },
  {
    docId: 'kb_safety_medlineplus_summary',
    category: 'B_FOOD_SAFETY',
    categoryLabel: 'Food Safety Core Steps',
    title: 'Food Safety: Clean, Separate, Cook, Chill',
    publisher: 'MedlinePlus / U.S. Department of Agriculture',
    url: 'https://medlineplus.gov/foodsafety.html',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'U.S. Government / NIH MedlinePlus public health summary.',
    content: [
      'Four Core Food Safety Steps (MedlinePlus / USDA):',
      '1. Clean: Wash hands, utensils, and surfaces often before and after handling raw food.',
      '2. Separate: Keep raw meat, poultry, seafood, and eggs away from ready-to-eat produce and cooked foods to prevent cross-contamination.',
      '3. Cook: Use a food thermometer to verify safe minimum internal temperatures (165F poultry/leftovers, 145F fish/whole steaks).',
      '4. Chill: Refrigerate promptly within 2 hours; check use-by dates and discard cans that bulge, leak, or have damaged seals.',
    ].join(' '),
  },

  // =========================================================================
  // CATEGORY C: INGREDIENT SUBSTITUTIONS
  // =========================================================================
  {
    docId: 'kb_sub_ndsu_dairy_yogurt',
    category: 'C_SUBSTITUTION',
    categoryLabel: 'Ingredient Substitution Guide',
    title: 'Ingredient Substitutions: Dairy, Plain Yogurt, Sour Cream & Butter (FN198)',
    publisher: 'North Dakota State University Extension',
    url: 'https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Land-grant university extension educational publication (FN198).',
    content: [
      'Ingredient Substitutions for Plain Yogurt and Dairy (NDSU Extension FN198):',
      'Plain Yogurt (1 cup): Substitute 1 cup buttermilk, OR 1 cup cottage cheese blended until smooth, OR 1 cup sour cream.',
      'Sour Cream (1 cup): Substitute 3 tablespoons butter + 7/8 cup sour milk, OR 7/8 cup buttermilk + 3 tablespoons butter.',
      'Whole Milk (1 cup): Substitute 1/2 cup evaporated milk + 1/2 cup water, OR 1 cup skim milk + 2 teaspoons melted butter.',
      'Butter (1 cup): Substitute 7/8 cup vegetable oil + 1/2 teaspoon salt (in baking/sauteing where butter flavor is less critical).',
      'Important Extension Caution: Substituting ingredients changes taste, color, moisture content, or texture of the dish. Note that FN198 lists dairy-based yogurt swaps (buttermilk, blended cottage cheese, sour cream) and does not specify plant-based vegan swaps or high-heat curry curdling prevention.',
    ].join(' '),
  },
  {
    docId: 'kb_sub_ndsu_thickeners_eggs',
    category: 'C_SUBSTITUTION',
    categoryLabel: 'Ingredient Substitution Guide',
    title: 'Ingredient Substitutions: Eggs, Thickeners, Leaveners & Spices (FN198)',
    publisher: 'North Dakota State University Extension',
    url: 'https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Land-grant university extension educational publication (FN198).',
    content: [
      'Ingredient Substitutions for Pantry Staples (NDSU Extension FN198):',
      'Egg (1 whole egg, about 3 tablespoons): Substitute 2 egg whites, OR 1 egg white + 2 teaspoons cooking oil, OR 2 egg yolks + 1 tablespoon water (in cookies).',
      'Cornstarch (1 tablespoon for thickening): Substitute 2 tablespoons all-purpose flour, OR 4 to 6 teaspoons quick-cooking tapioca.',
      'Baking Powder (1 teaspoon): Substitute 1/4 teaspoon baking soda + 1/2 cup buttermilk or plain yogurt (and reduce other recipe liquid by 1/2 cup).',
      'Allspice (1 teaspoon): Substitute 1/2 teaspoon cinnamon + 1/2 teaspoon ground cloves.',
      'Caution: Substitutions can alter flavor, moisture, and texture.',
    ].join(' '),
  },

  // =========================================================================
  // CATEGORY D: CUISINE INGREDIENTS, FLAVOR COMBINATIONS & TECHNIQUES
  // =========================================================================
  {
    docId: 'kb_tech_purdue_herbs_spices',
    category: 'D_CUISINE_TECHNIQUE',
    categoryLabel: 'Flavor & Seasoning Technique',
    title: 'Add Flavor With Herbs and Spices',
    publisher: 'Purdue University Extension',
    url: 'https://extension.purdue.edu/news/county/putnam/2024/06/add-flavor-with-herbs-and-spices.html',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Land-grant university extension public educational article.',
    content: [
      'Herbs, Spices, Marinades & Flavor Ratios (Purdue Extension):',
      'Fresh vs Dried Herb Ratio: Use a 3:1 fresh-to-dried ratio (1 tablespoon finely chopped fresh herbs equals 1 teaspoon crumbled dried herbs, or 1/4 to 1/2 teaspoon ground dried).',
      'Delicate vs Hardy Herbs: Add delicate fresh herbs (cilantro, parsley, basil, dill) near the end of cooking to keep bright aroma; add dried herbs earlier so flavors infuse.',
      'Wet Rubs & Marinades: Make wet spice rubs using oil mixed with mustard or plain yogurt so seasonings adhere to chicken, fish, or vegetables. Marinades pair herbs and spices with oil plus an acidic ingredient such as yogurt, citrus juice (lemon/lime), or vinegar to tenderize and brighten flavor.',
    ].join(' '),
  },
  {
    docId: 'kb_tech_culinarypro_aromatics',
    category: 'D_CUISINE_TECHNIQUE',
    categoryLabel: 'Aromatic Bases & Technique',
    title: 'Aromatics and How to Use Them',
    publisher: 'The Culinary Pro',
    url: 'https://www.theculinarypro.com/aromatics-and-how-to-use-them',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Culinary reference summarized strictly for instructional RAG retrieval.',
    content: [
      'Classic Aromatic Flavor Bases (The Culinary Pro):',
      'Mirepoix: 2 parts onion, 1 part carrot, 1 part celery — foundational base for soups, stews, and braises.',
      'Italian Soffritto: Finely diced onion, carrot, celery, and garlic cooked slowly in olive oil until sweet and translucent.',
      'Spanish / Latin Sofrito: Onions, garlic, bell peppers, and tomatoes gently cooked in oil (often with cilantro) as the savory base for beans, rice dishes, and stews.',
      'Technique: Sweat diced aromatics gently in oil to release sweetness without browning for delicate soups/sauces, or caramelize slowly at moderate heat for deeper savory curries, bhunas, and braises before deglazing or adding tomatoes.',
    ].join(' '),
  },
  {
    docId: 'kb_tech_culinarypro_asian',
    category: 'D_CUISINE_TECHNIQUE',
    categoryLabel: 'Asian Cuisine Foundations',
    title: 'Asian Culinary Foundations: Japanese, Chinese & South Asian Techniques',
    publisher: 'The Culinary Pro',
    url: 'https://www.theculinarypro.com/asian/',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Culinary reference summarized strictly for instructional RAG retrieval.',
    content: [
      'Japanese, Chinese & South Asian Ingredient Pairings (The Culinary Pro):',
      'Japanese Cuisine: Balances umami and clean seasonal ingredients. Core pantry elements include dashi (kombu kelp, katsuobushi, or dried shiitake), white/red miso paste (whisked in off-boil), soy sauce (shoyu), rice vinegar, ginger, scallions, sesame oil, short-grain rice, and udon noodles. Key methods: simmering (nimono), pan-searing, and steaming.',
      'Chinese Cuisine: Combines aromatic trio ginger, garlic, and scallions with soy sauce, sesame oil, star anise, and chili. Uses high-heat stir-frying with pre-prepped bite-sized ingredients, steaming, and slow braising.',
      'Indian & South Asian Home Cooking: Builds depth through spice tempering (tadka / panch phutana in hot oil), layered onions, ginger, garlic, tomatoes, lentils (dal), chickpeas, plain yogurt marinades/gravies, and gentle braising or dry-roasting flatbreads.',
    ].join(' '),
  },
  {
    docId: 'kb_tech_culinarypro_latin_saute',
    category: 'D_CUISINE_TECHNIQUE',
    categoryLabel: 'Mexican Cuisine & Sautéing',
    title: 'Latin American / Mexican Flavors and Sautéing Method',
    publisher: 'The Culinary Pro',
    url: 'https://www.theculinarypro.com/latin-american',
    accessedAt: '2026-12-05',
    reuseLicenseNotes: 'Culinary reference summarized strictly for instructional RAG retrieval.',
    content: [
      'Mexican Ingredients, Flavor Pairings & Pan-Searing (The Culinary Pro):',
      'Mexican Culinary Pantry: Anchored by corn (corn tortillas, masa), black/pinto beans, chilies (jalapeno, poblano, serrano, dried ancho/guajillo), tomatoes, onions, garlic, lime, fresh cilantro, avocado, cumin, oregano, and warm spices (cinnamon, cloves). Iconic combinations include roasted salsa roja/verde, pico de gallo, black bean & rice bowls, and crisp fish or lentil tacos.',
      'Sauteing & Pan-Searing Technique: Preheat pan and oil before adding dry-patted protein or vegetables in a single uncrowded layer to encourage browning (Maillard flavor); deglaze pan fond with lime juice, broth, or tomato juices to build a quick pan sauce.',
    ].join(' '),
  },
];

const ingredientNames = new Map([...SAMPLE_INGREDIENTS, ...SOURCE_RECIPE_INGREDIENTS].map(i => [i.id, i.name]));
for (const r of SOURCE_CHECKED_RECIPES) {
  RAG_CORPUS_DOCUMENTS.push({
    docId: r.id, category: 'A_RECIPE', categoryLabel: 'Source-checked recipe',
    title: r.title, publisher: r.source.publisher, url: r.source.url,
    accessedAt: r.source.accessedAt, reuseLicenseNotes: r.source.reuseLicenseNotes,
    statusNote: 'Source-checked adaptation; independent human review pending. Nutrition unknown.',
    cuisineTags: [r.cuisine],
    content: [r.title + ': ' + r.servings + ' servings, ' + r.cookingTimeMinutes + ' minutes including preparation.',
      'Ingredients: ' + r.ingredients.map(i => `${ingredientNames.get(i.ingredientId)}: ${i.quantity} ${i.unit}`).join('; '),
      'Method: ' + r.steps.join(' '), 'Adaptations: ' + r.provenance.projectAdaptations.join(' '),
      'Nutrition and dietary/allergen suitability unknown.'].join(' '),
  });
}
