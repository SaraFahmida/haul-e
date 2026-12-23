import { SOURCE_RECIPE_INGREDIENTS, SOURCE_PLANNABLE_RECIPES } from '../knowledge-base/sourceRecipes.ts';
import type {
  CanonicalIngredient,
  CurrencyCode,
  CuisineOption,
  DemoRecipe,
  MealSlot,
  PlannedCookingEvent,
  SpiceLevel,
  UserPreferences,
} from './types.ts';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; usdMultiplier: number; label: string }
> = {
  USD: { symbol: '$', usdMultiplier: 1, label: 'USD ($)' },
  BDT: { symbol: '৳', usdMultiplier: 119, label: 'BDT (৳)' },
  GBP: { symbol: '£', usdMultiplier: 0.79, label: 'GBP (£)' },
  EUR: { symbol: '€', usdMultiplier: 0.92, label: 'EUR (€)' },
  JPY: { symbol: '¥', usdMultiplier: 150, label: 'JPY (¥)' },
  INR: { symbol: '₹', usdMultiplier: 84, label: 'INR (₹)' },
};

export function formatIllustrativeMoney(usdAmount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.USD;
  const converted = usdAmount * meta.usdMultiplier;
  if (currency === 'JPY' || currency === 'BDT') {
    return `${meta.symbol}${Math.round(converted).toLocaleString('en-US')}`;
  }
  return `${meta.symbol}${converted.toFixed(2)}`;
}

export function formatDirectMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.USD;
  if (currency === 'JPY' || currency === 'BDT') {
    return `${meta.symbol}${Math.round(amount).toLocaleString('en-US')}`;
  }
  return `${meta.symbol}${amount.toFixed(2)}`;
}

export const SAMPLE_INGREDIENTS: CanonicalIngredient[] = [
  {
    id: 'chicken_breast',
    name: 'Chicken Breast (Boneless)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 500,
    samplePackagePriceUsd: 4.5,
    sampleUnitValueUsd: 0.009,
  },
  {
    id: 'chicken_thigh',
    name: 'Chicken Thighs (Bone-in)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 750,
    samplePackagePriceUsd: 4.8,
    sampleUnitValueUsd: 0.0064,
  },
  {
    id: 'salmon_fillet',
    name: 'Salmon Fillet',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 400,
    samplePackagePriceUsd: 7.2,
    sampleUnitValueUsd: 0.018,
  },
  {
    id: 'prawn_shrimp',
    name: 'Prawns / Shrimp (Peeled)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 400,
    samplePackagePriceUsd: 6.4,
    sampleUnitValueUsd: 0.016,
  },
  {
    id: 'beef_strips',
    name: 'Thinly Sliced Beef',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 500,
    samplePackagePriceUsd: 6.8,
    sampleUnitValueUsd: 0.0136,
  },
  {
    id: 'firm_tofu',
    name: 'Firm Tofu',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 400,
    samplePackagePriceUsd: 2.6,
    sampleUnitValueUsd: 0.0065,
  },
  {
    id: 'red_lentils',
    name: 'Red Lentils (Masoor Dal)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 3.1,
    sampleUnitValueUsd: 0.0031,
  },
  {
    id: 'chickpeas_dry',
    name: 'Chickpeas (Kabuli Chana)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 500,
    samplePackagePriceUsd: 2.2,
    sampleUnitValueUsd: 0.0044,
  },
  {
    id: 'eggs',
    name: 'Eggs',
    canonicalUnit: 'count',
    category: 'Dairy & Eggs',
    samplePackageSize: 12,
    samplePackagePriceUsd: 3.6,
    sampleUnitValueUsd: 0.3,
  },
  {
    id: 'basmati_rice',
    name: 'Basmati Rice',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 3.4,
    sampleUnitValueUsd: 0.0034,
  },
  {
    id: 'japanese_short_grain_rice',
    name: 'Japanese Short-Grain Rice',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 4.2,
    sampleUnitValueUsd: 0.0042,
  },
  {
    id: 'rolled_oats',
    name: 'Rolled Oats',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 500,
    samplePackagePriceUsd: 2.1,
    sampleUnitValueUsd: 0.0042,
  },
  {
    id: 'whole_wheat_atta',
    name: 'Whole Wheat Flour (Atta)',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 2.5,
    sampleUnitValueUsd: 0.0025,
  },
  {
    id: 'udon_noodles',
    name: 'Udon Noodles (Fresh Pack)',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 400,
    samplePackagePriceUsd: 2.9,
    sampleUnitValueUsd: 0.00725,
  },
  {
    id: 'onion',
    name: 'Yellow / Red Onions',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 1.8,
    sampleUnitValueUsd: 0.0018,
  },
  {
    id: 'tomato',
    name: 'Tomatoes',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 500,
    samplePackagePriceUsd: 2.0,
    sampleUnitValueUsd: 0.004,
  },
  {
    id: 'potato',
    name: 'Potatoes',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 1.9,
    sampleUnitValueUsd: 0.0019,
  },
  {
    id: 'spinach',
    name: 'Fresh Spinach',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 250,
    samplePackagePriceUsd: 2.4,
    sampleUnitValueUsd: 0.0096,
  },
  {
    id: 'broccoli',
    name: 'Broccoli Florets',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 400,
    samplePackagePriceUsd: 2.2,
    sampleUnitValueUsd: 0.0055,
  },
  {
    id: 'cauliflower',
    name: 'Cauliflower Florets',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 500,
    samplePackagePriceUsd: 2.3,
    sampleUnitValueUsd: 0.0046,
  },
  {
    id: 'banana',
    name: 'Bananas',
    canonicalUnit: 'count',
    category: 'Produce',
    samplePackageSize: 6,
    samplePackagePriceUsd: 1.8,
    sampleUnitValueUsd: 0.3,
  },
  {
    id: 'garlic_bulb',
    name: 'Garlic Bulbs',
    canonicalUnit: 'count',
    category: 'Spices & Aromatics',
    // Intentionally omit samplePackagePriceUsd so incomplete checkout estimate handling is real and testable
    samplePackageSize: 3,
  },
  {
    id: 'ginger_root',
    name: 'Fresh Ginger',
    canonicalUnit: 'g',
    category: 'Spices & Aromatics',
    samplePackageSize: 200,
    samplePackagePriceUsd: 1.4,
    sampleUnitValueUsd: 0.007,
  },
  {
    id: 'milk',
    name: 'Whole Milk',
    canonicalUnit: 'ml',
    category: 'Dairy & Eggs',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 1.9,
    sampleUnitValueUsd: 0.0019,
  },
  {
    id: 'plain_yogurt',
    name: 'Plain Yogurt (Doi)',
    canonicalUnit: 'g',
    category: 'Dairy & Eggs',
    samplePackageSize: 500,
    samplePackagePriceUsd: 2.8,
    sampleUnitValueUsd: 0.0056,
  },
  {
    id: 'mustard_oil',
    name: 'Mustard Oil',
    canonicalUnit: 'ml',
    category: 'Pantry & Oils',
    samplePackageSize: 500,
    samplePackagePriceUsd: 3.9,
    sampleUnitValueUsd: 0.0078,
  },
  {
    id: 'vegetable_oil',
    name: 'Neutral Cooking Oil',
    canonicalUnit: 'ml',
    category: 'Pantry & Oils',
    samplePackageSize: 1000,
    samplePackagePriceUsd: 3.2,
    sampleUnitValueUsd: 0.0032,
  },
  {
    id: 'sesame_oil',
    name: 'Toasted Sesame Oil',
    canonicalUnit: 'ml',
    category: 'Pantry & Oils',
    samplePackageSize: 250,
    samplePackagePriceUsd: 3.5,
    sampleUnitValueUsd: 0.014,
  },
  {
    id: 'soy_sauce',
    name: 'Soy Sauce',
    canonicalUnit: 'ml',
    category: 'Pantry & Oils',
    samplePackageSize: 500,
    samplePackagePriceUsd: 3.0,
    sampleUnitValueUsd: 0.006,
  },
  {
    id: 'miso_paste',
    name: 'White Miso Paste',
    canonicalUnit: 'g',
    category: 'Pantry & Oils',
    samplePackageSize: 300,
    samplePackagePriceUsd: 3.8,
    sampleUnitValueUsd: 0.0126,
  },
  {
    id: 'roasted_peanuts',
    name: 'Roasted Peanuts',
    canonicalUnit: 'g',
    category: 'Pantry & Oils',
    samplePackageSize: 250,
    samplePackagePriceUsd: 2.3,
    sampleUnitValueUsd: 0.0092,
  },
  // Additional global canonical ingredients for multi-cuisine and source-grounded planning
  // (Package prices omitted intentionally so missing supermarket prices are flagged honestly)
  {
    id: 'olive_oil',
    name: 'Olive Oil',
    canonicalUnit: 'ml',
    category: 'Pantry & Oils',
    samplePackageSize: 500,
  },
  {
    id: 'black_beans',
    name: 'Black Beans (Cooked / Canned, Drained)',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 400,
  },
  {
    id: 'corn_tortillas',
    name: 'Corn Tortillas',
    canonicalUnit: 'count',
    category: 'Grains & Staples',
    samplePackageSize: 12,
  },
  {
    id: 'bell_pepper',
    name: 'Bell Peppers',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 300,
  },
  {
    id: 'lime',
    name: 'Fresh Limes',
    canonicalUnit: 'count',
    category: 'Produce',
    samplePackageSize: 4,
  },
  {
    id: 'avocado',
    name: 'Avocados',
    canonicalUnit: 'count',
    category: 'Produce',
    samplePackageSize: 2,
  },
  {
    id: 'cilantro',
    name: 'Fresh Cilantro',
    canonicalUnit: 'g',
    category: 'Spices & Aromatics',
    samplePackageSize: 50,
  },
  {
    id: 'pasta_dry',
    name: 'Dried Pasta',
    canonicalUnit: 'g',
    category: 'Grains & Staples',
    samplePackageSize: 500,
  },
  {
    id: 'cod_fillet',
    name: 'Cod / White Fish Fillet',
    canonicalUnit: 'g',
    category: 'Protein',
    samplePackageSize: 450,
  },
  {
    id: 'kale',
    name: 'Fresh Kale',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 250,
  },
  {
    id: 'carrot',
    name: 'Carrots',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 500,
  },
  {
    id: 'cabbage',
    name: 'Green / Red Cabbage',
    canonicalUnit: 'g',
    category: 'Produce',
    samplePackageSize: 600,
  },
  {
    id: 'cheddar_cheese',
    name: 'Shredded Cheese',
    canonicalUnit: 'g',
    category: 'Dairy & Eggs',
    samplePackageSize: 200,
  },
  {
    id: 'kimchi',
    name: 'Kimchi',
    canonicalUnit: 'g',
    category: 'Pantry & Oils',
    samplePackageSize: 400,
  },
  {
    id: 'gochujang',
    name: 'Gochujang (Korean Chili Paste)',
    canonicalUnit: 'g',
    category: 'Pantry & Oils',
    samplePackageSize: 200,
  },
];

export const SAMPLE_RECIPES: DemoRecipe[] = [
  // ---------------- BANGLADESHI ----------------
  {
    id: 'bd_dim_bhuna_roti',
    title: 'Bangladeshi Dim Bhuna & Whole Wheat Roti',
    cuisine: 'Bangladeshi',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'eggs', quantity: 4, unit: 'count' },
      { ingredientId: 'whole_wheat_atta', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 100, unit: 'g' },
      { ingredientId: 'tomato', quantity: 120, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Boil eggs for 8 minutes, peel, and lightly score the sides.',
      'Knead atta with warm water and dry-roast soft whole wheat rotis on a tawa.',
      'Saute onions and tomatoes in mustard oil until jammy, then coat the eggs in the masala.',
    ],
    nutritionPerServing: {
      calories: 470,
      proteinG: 22,
      carbsG: 56,
      fatG: 17,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_masoor_dal_rice',
    title: 'Bangladeshi Masoor Dal & Steamed Basmati',
    cuisine: 'Bangladeshi',
    mealSlot: 'Lunch',
    baseServings: 4,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'red_lentils', quantity: 300, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 400, unit: 'g' },
      { ingredientId: 'onion', quantity: 150, unit: 'g' },
      { ingredientId: 'tomato', quantity: 150, unit: 'g' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'mustard_oil', quantity: 30, unit: 'ml' },
    ],
    steps: [
      'Rinse red lentils and basmati rice separately until the water runs clear.',
      'Simmer lentils with diced tomato, sliced onion, and water for 18 minutes until tender.',
      'Steam basmati rice in a covered pot over low heat for 15 minutes.',
      'Temper crushed garlic cloves in hot mustard oil and pour over the finished dal.',
    ],
    nutritionPerServing: {
      calories: 495,
      proteinG: 20,
      carbsG: 84,
      fatG: 9,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_aloo_bhorta_dal',
    title: 'Aloo Bhorta, Masoor Dal & Basmati Plate',
    cuisine: 'Bangladeshi',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'potato', quantity: 350, unit: 'g' },
      { ingredientId: 'red_lentils', quantity: 140, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 80, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Boil potatoes until tender and mash with finely sliced raw onion and mustard oil.',
      'Simmer red lentils into a light comforting dal and steam basmati rice alongside.',
    ],
    nutritionPerServing: {
      calories: 515,
      proteinG: 18,
      carbsG: 90,
      fatG: 10,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_shorshe_fish_rice',
    title: 'Mustard-Glazed Salmon & Steamed Basmati',
    cuisine: 'Bangladeshi',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'salmon_fillet', quantity: 320, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 200, unit: 'g' },
      { ingredientId: 'onion', quantity: 80, unit: 'g' },
      { ingredientId: 'tomato', quantity: 100, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 25, unit: 'ml' },
    ],
    steps: [
      'Pan-sear salmon fillets gently in mustard oil until lightly browned.',
      'Simmer onion and tomato in the pan juices for 6 minutes and spoon over fish with steamed rice.',
    ],
    nutritionPerServing: {
      calories: 560,
      proteinG: 36,
      carbsG: 48,
      fatG: 24,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_spinach_lentil_khichuri',
    title: 'Bangladeshi Spinach & Lentil Khichuri',
    cuisine: 'Bangladeshi',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 35,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'red_lentils', quantity: 150, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'spinach', quantity: 140, unit: 'g' },
      { ingredientId: 'onion', quantity: 80, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Saute sliced onion and grated ginger in mustard oil.',
      'Fold in rinsed basmati rice and red lentils, add warm water, and simmer covered for 20 minutes.',
      'Stir in chopped fresh spinach during the final 3 minutes until wilted.',
    ],
    nutritionPerServing: {
      calories: 485,
      proteinG: 20,
      carbsG: 79,
      fatG: 10,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_beef_bhuna_rice',
    title: 'Bangladeshi Beef Bhuna & Steamed Basmati',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 45,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'beef_strips', quantity: 340, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 120, unit: 'g' },
      { ingredientId: 'tomato', quantity: 100, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Saute sliced onions and ginger in mustard oil until deeply browned.',
      'Sear beef strips with chopped tomatoes and simmer covered until tender and saucy.',
      'Serve warm alongside steamed basmati rice.',
    ],
    nutritionPerServing: {
      calories: 615,
      proteinG: 40,
      carbsG: 54,
      fatG: 26,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_egg_potato_curry',
    title: 'Bangladeshi Dim Aloo Curry & Basmati Rice',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'eggs', quantity: 4, unit: 'count' },
      { ingredientId: 'potato', quantity: 240, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 90, unit: 'g' },
      { ingredientId: 'tomato', quantity: 100, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Boil eggs and pan-fry lightly with potato cubes in mustard oil.',
      'Simmer with onion and tomato until potatoes are fork-tender and serve with basmati rice.',
    ],
    nutritionPerServing: {
      calories: 560,
      proteinG: 21,
      carbsG: 72,
      fatG: 20,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_salmon_spinach_jhol',
    title: 'Bangladeshi Light Fish & Spinach Jhol with Rice',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'salmon_fillet', quantity: 300, unit: 'g' },
      { ingredientId: 'spinach', quantity: 140, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 80, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Lightly sear salmon in mustard oil and set aside.',
      'Simmer sliced onion in light broth, fold in spinach and fish for 5 minutes, and serve over rice.',
    ],
    nutritionPerServing: {
      calories: 525,
      proteinG: 35,
      carbsG: 48,
      fatG: 21,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_chicken_bhuna',
    title: 'Home-Style Chicken Bhuna with Potatoes',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 4,
    prepMinutes: 45,
    spiceLevel: 'Hot',
    dietaryTags: ['Halal', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'chicken_breast', quantity: 800, unit: 'g' },
      { ingredientId: 'potato', quantity: 300, unit: 'g' },
      { ingredientId: 'onion', quantity: 200, unit: 'g' },
      { ingredientId: 'tomato', quantity: 200, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 30, unit: 'g' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'mustard_oil', quantity: 45, unit: 'ml' },
    ],
    steps: [
      'Slice onions thinly and saute in mustard oil until deep golden brown.',
      'Add minced ginger and garlic, then stir in diced tomatoes until softened.',
      'Add cubed chicken breast and potato wedges; sear on medium heat for 10 minutes.',
      'Cover and simmer gently with a splash of warm water for 20 minutes until thick.',
    ],
    nutritionPerServing: {
      calories: 430,
      proteinG: 46,
      carbsG: 24,
      fatG: 16,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_chicken_jhol_rice',
    title: 'Light Chicken & Potato Curry with Basmati',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 40,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'chicken_thigh', quantity: 380, unit: 'g' },
      { ingredientId: 'potato', quantity: 180, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'onion', quantity: 100, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Brown chicken thighs and halved potatoes with onion and ginger in oil.',
      'Simmer with warm broth until tender and serve over steamed basmati rice.',
    ],
    nutritionPerServing: {
      calories: 575,
      proteinG: 34,
      carbsG: 56,
      fatG: 22,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_chickpea_spinach_curry',
    title: 'Chana & Spinach Curry with Whole Wheat Roti',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 35,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'chickpeas_dry', quantity: 160, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'whole_wheat_atta', quantity: 160, unit: 'g' },
      { ingredientId: 'onion', quantity: 90, unit: 'g' },
      { ingredientId: 'tomato', quantity: 120, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Simmer soaked chickpeas with onion and tomato in mustard oil until saucy.',
      'Wilt fresh spinach into the curry and serve with freshly roasted atta rotis.',
    ],
    nutritionPerServing: {
      calories: 490,
      proteinG: 21,
      carbsG: 78,
      fatG: 11,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'bd_prawn_tomato_bhuna',
    title: 'Tomato & Garlic Prawn Bhuna with Rice',
    cuisine: 'Bangladeshi',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'prawn_shrimp', quantity: 300, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'tomato', quantity: 160, unit: 'g' },
      { ingredientId: 'onion', quantity: 100, unit: 'g' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'mustard_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Cook sliced onion, minced garlic, and chopped tomatoes in mustard oil into a rich paste.',
      'Toss in prawns for 5 minutes until pink and serve alongside steamed basmati rice.',
    ],
    nutritionPerServing: {
      calories: 480,
      proteinG: 32,
      carbsG: 52,
      fatG: 14,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },

  // ---------------- JAPANESE ----------------
  {
    id: 'jp_tamago_rice_bowl',
    title: 'Japanese Soft-Scrambled Egg & Short-Grain Rice',
    cuisine: 'Japanese',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 15,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'eggs', quantity: 4, unit: 'count' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 200, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 15, unit: 'ml' },
      { ingredientId: 'sesame_oil', quantity: 10, unit: 'ml' },
    ],
    steps: [
      'Steam Japanese short-grain rice until glossy.',
      'Soft-scramble beaten eggs in toasted sesame oil and serve over rice with a drizzle of soy sauce.',
    ],
    nutritionPerServing: {
      calories: 430,
      proteinG: 17,
      carbsG: 55,
      fatG: 15,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_miso_soup_tofu_rice',
    title: 'Morning Miso Soup, Silky Tofu & Rice',
    cuisine: 'Japanese',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 15,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'firm_tofu', quantity: 200, unit: 'g' },
      { ingredientId: 'spinach', quantity: 100, unit: 'g' },
      { ingredientId: 'miso_paste', quantity: 35, unit: 'g' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 200, unit: 'g' },
    ],
    steps: [
      'Warm cubed tofu and spinach in simmering water, remove from heat, and dissolve white miso paste.',
      'Serve alongside warm bowls of steamed short-grain rice.',
    ],
    nutritionPerServing: {
      calories: 375,
      proteinG: 16,
      carbsG: 58,
      fatG: 8,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_miso_tofu_udon',
    title: 'Miso Tofu & Spinach Udon Soup',
    cuisine: 'Japanese',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 20,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'udon_noodles', quantity: 400, unit: 'g' },
      { ingredientId: 'firm_tofu', quantity: 300, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'miso_paste', quantity: 50, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 20, unit: 'ml' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
    ],
    steps: [
      'Simmer water with sliced ginger and soy sauce for 5 minutes to build a light broth.',
      'Add cubed firm tofu and udon noodles; cook until noodles are heated through.',
      'Turn heat to low, whisk in white miso paste without boiling, and wilt spinach leaves on top.',
    ],
    nutritionPerServing: {
      calories: 445,
      proteinG: 24,
      carbsG: 64,
      fatG: 9,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_soy_ginger_chicken_udon',
    title: 'Soy-Ginger Chicken & Broccoli Udon',
    cuisine: 'Japanese',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'chicken_breast', quantity: 300, unit: 'g' },
      { ingredientId: 'udon_noodles', quantity: 400, unit: 'g' },
      { ingredientId: 'broccoli', quantity: 200, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 30, unit: 'ml' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'sesame_oil', quantity: 10, unit: 'ml' },
    ],
    steps: [
      'Stir-fry sliced chicken breast with grated ginger in sesame oil until cooked through.',
      'Toss in steamed broccoli florets, udon noodles, and soy sauce for 3 minutes.',
    ],
    nutritionPerServing: {
      calories: 530,
      proteinG: 41,
      carbsG: 65,
      fatG: 10,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_garlic_prawn_rice_bowl',
    title: 'Garlic Soy Prawn & Spinach Rice Bowl',
    cuisine: 'Japanese',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'prawn_shrimp', quantity: 280, unit: 'g' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 220, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 25, unit: 'ml' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'sesame_oil', quantity: 10, unit: 'ml' },
    ],
    steps: [
      'Sear prawns with minced garlic in sesame oil, then deglaze with soy sauce.',
      'Wilt spinach briefly in the pan and serve over warm short-grain rice.',
    ],
    nutritionPerServing: {
      calories: 470,
      proteinG: 31,
      carbsG: 60,
      fatG: 10,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_crispy_tofu_broccoli_don',
    title: 'Pan-Seared Tofu & Broccoli Donburi',
    cuisine: 'Japanese',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'firm_tofu', quantity: 350, unit: 'g' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 220, unit: 'g' },
      { ingredientId: 'broccoli', quantity: 220, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 30, unit: 'ml' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'sesame_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Pan-sear pressed tofu cubes in sesame oil until crisp on the edges.',
      'Toss with steamed broccoli, grated ginger, and soy sauce; serve over short-grain rice.',
    ],
    nutritionPerServing: {
      calories: 495,
      proteinG: 24,
      carbsG: 62,
      fatG: 16,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_teriyaki_salmon_bowl',
    title: 'Pan-Seared Salmon & Broccoli Rice Bowl',
    cuisine: 'Japanese',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'salmon_fillet', quantity: 350, unit: 'g' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 240, unit: 'g' },
      { ingredientId: 'broccoli', quantity: 250, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 40, unit: 'ml' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Cook rinsed Japanese short-grain rice until plump and tender.',
      'Steam broccoli florets for 4 minutes until bright green and crisp-tender.',
      'Sear salmon fillets skin-side down in neutral oil, then glaze with soy sauce and grated ginger.',
      'Serve salmon and broccoli over steamed rice.',
    ],
    nutritionPerServing: {
      calories: 610,
      proteinG: 40,
      carbsG: 62,
      fatG: 21,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_ginger_chicken_oyakodon',
    title: 'Ginger Chicken & Egg Rice Bowl (Oyakodon-Style)',
    cuisine: 'Japanese',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'chicken_thigh', quantity: 320, unit: 'g' },
      { ingredientId: 'eggs', quantity: 3, unit: 'count' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 220, unit: 'g' },
      { ingredientId: 'onion', quantity: 100, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 30, unit: 'ml' },
      { ingredientId: 'ginger_root', quantity: 15, unit: 'g' },
    ],
    steps: [
      'Simmer sliced onion, bite-sized chicken, grated ginger, and soy sauce in a shallow pan.',
      'Pour lightly beaten eggs over the simmering chicken, cover 2 minutes until just set, and slide over rice.',
    ],
    nutritionPerServing: {
      calories: 590,
      proteinG: 39,
      carbsG: 60,
      fatG: 20,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_sesame_beef_rice_bowl',
    title: 'Ginger Soy Beef & Spinach Rice Bowl',
    cuisine: 'Japanese',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'beef_strips', quantity: 300, unit: 'g' },
      { ingredientId: 'japanese_short_grain_rice', quantity: 220, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'onion', quantity: 100, unit: 'g' },
      { ingredientId: 'soy_sauce', quantity: 30, unit: 'ml' },
      { ingredientId: 'sesame_oil', quantity: 10, unit: 'ml' },
    ],
    steps: [
      'Sear beef strips and sliced onion quickly over high heat in sesame oil.',
      'Add soy sauce and spinach until wilted, then serve over warm short-grain rice.',
    ],
    nutritionPerServing: {
      calories: 580,
      proteinG: 36,
      carbsG: 58,
      fatG: 21,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'jp_pan_seared_salmon_udon',
    title: 'Miso-Glazed Salmon & Spinach Udon',
    cuisine: 'Japanese',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Pescatarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'salmon_fillet', quantity: 320, unit: 'g' },
      { ingredientId: 'udon_noodles', quantity: 400, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'miso_paste', quantity: 40, unit: 'g' },
      { ingredientId: 'sesame_oil', quantity: 10, unit: 'ml' },
    ],
    steps: [
      'Brush salmon with white miso paste and pan-sear gently in sesame oil until flaky.',
      'Serve alongside warm udon noodles tossed with wilted spinach.',
    ],
    nutritionPerServing: {
      calories: 575,
      proteinG: 39,
      carbsG: 58,
      fatG: 19,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },

  // ---------------- INDIAN ----------------
  {
    id: 'in_egg_bhurji_toast',
    title: 'Masala Egg Bhurji & Yogurt Bowl',
    cuisine: 'Indian',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 15,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'eggs', quantity: 4, unit: 'count' },
      { ingredientId: 'onion', quantity: 80, unit: 'g' },
      { ingredientId: 'tomato', quantity: 100, unit: 'g' },
      { ingredientId: 'plain_yogurt', quantity: 150, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Saute finely chopped onion and tomato in oil until fragrant.',
      'Whisk eggs lightly and scramble gently in the pan until soft curds form.',
      'Serve warm with a small side of chilled plain yogurt.',
    ],
    // Intentionally omit carbs/fat or set partial nutrition to verify "Unavailable" display
    nutritionPerServing: {
      calories: 310,
      proteinG: 19,
      carbsG: null,
      fatG: null,
    },
    sampleNote: 'Demonstration sample recipe; partial nutrition fields left unavailable where unverified.',
  },
  {
    id: 'in_savory_oats_upma',
    title: 'Spiced Vegetable Savory Oats',
    cuisine: 'Indian',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 15,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'rolled_oats', quantity: 140, unit: 'g' },
      { ingredientId: 'onion', quantity: 70, unit: 'g' },
      { ingredientId: 'tomato', quantity: 90, unit: 'g' },
      { ingredientId: 'spinach', quantity: 80, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Saute chopped onion and tomato in oil until soft.',
      'Toast rolled oats briefly, add water, and simmer 5 minutes before folding in spinach.',
    ],
    nutritionPerServing: {
      calories: 315,
      proteinG: 10,
      carbsG: 48,
      fatG: 9,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'in_lentil_spinach_tadka',
    title: 'Spinach Dal Tadka & Basmati Rice',
    cuisine: 'Indian',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'red_lentils', quantity: 180, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'spinach', quantity: 150, unit: 'g' },
      { ingredientId: 'tomato', quantity: 120, unit: 'g' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'vegetable_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Simmer red lentils with chopped tomato until creamy, then fold in fresh spinach.',
      'Finish with a warm garlic tadka and serve over steamed basmati rice.',
    ],
    nutritionPerServing: {
      calories: 500,
      proteinG: 21,
      carbsG: 82,
      fatG: 10,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'in_yogurt_chickpea_bowl',
    title: 'Warm Chickpea, Potato & Yogurt Chaat Bowl',
    cuisine: 'Indian',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 25,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'chickpeas_dry', quantity: 160, unit: 'g' },
      { ingredientId: 'potato', quantity: 200, unit: 'g' },
      { ingredientId: 'plain_yogurt', quantity: 160, unit: 'g' },
      { ingredientId: 'tomato', quantity: 120, unit: 'g' },
      { ingredientId: 'onion', quantity: 70, unit: 'g' },
    ],
    steps: [
      'Simmer chickpeas and diced potatoes until tender.',
      'Top warm bowls with chopped tomato, onion, and cool plain yogurt.',
    ],
    nutritionPerServing: {
      calories: 430,
      proteinG: 19,
      carbsG: 72,
      fatG: 7,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'in_chana_masala_roti',
    title: 'Spiced Chickpea Curry & Whole Wheat Roti',
    cuisine: 'Indian',
    mealSlot: 'Dinner',
    baseServings: 4,
    prepMinutes: 40,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'chickpeas_dry', quantity: 350, unit: 'g' },
      { ingredientId: 'whole_wheat_atta', quantity: 320, unit: 'g' },
      { ingredientId: 'onion', quantity: 180, unit: 'g' },
      { ingredientId: 'tomato', quantity: 250, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 25, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 30, unit: 'ml' },
    ],
    steps: [
      'Soak and simmer chickpeas until creamy inside, reserving a cup of cooking liquid.',
      'Saute onions and ginger in oil, add tomatoes, and cook down into a thick masala.',
      'Fold in chickpeas and simmer 15 minutes while kneading atta dough and rolling flatbreads.',
      'Dry-roast rotis on a hot skillet until puffed and serve alongside the curry.',
    ],
    nutritionPerServing: {
      calories: 520,
      proteinG: 21,
      carbsG: 85,
      fatG: 11,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'in_garlic_chicken_skillet',
    title: 'Ginger-Garlic Chicken & Cauliflower Skillet with Roti',
    cuisine: 'Indian',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 35,
    spiceLevel: 'Medium',
    dietaryTags: ['Halal', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'chicken_breast', quantity: 320, unit: 'g' },
      { ingredientId: 'cauliflower', quantity: 260, unit: 'g' },
      { ingredientId: 'whole_wheat_atta', quantity: 160, unit: 'g' },
      { ingredientId: 'tomato', quantity: 120, unit: 'g' },
      { ingredientId: 'ginger_root', quantity: 20, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Roast cauliflower florets and seared chicken cubes in oil with grated ginger and tomato.',
      'Serve hot with freshly cooked whole wheat rotis.',
    ],
    nutritionPerServing: {
      calories: 510,
      proteinG: 43,
      carbsG: 54,
      fatG: 13,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },

  // ---------------- OTHER / MIXED ----------------
  {
    id: 'mix_banana_oats_breakfast',
    title: 'Warm Milk Oats with Sliced Banana',
    cuisine: 'Other',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 10,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian'],
    ingredients: [
      { ingredientId: 'rolled_oats', quantity: 120, unit: 'g' },
      { ingredientId: 'milk', quantity: 400, unit: 'ml' },
      { ingredientId: 'banana', quantity: 2, unit: 'count' },
    ],
    steps: [
      'Simmer rolled oats in milk over gentle heat for 6 minutes, stirring occasionally.',
      'Top bowls with freshly sliced banana.',
    ],
    nutritionPerServing: {
      calories: 340,
      proteinG: 13,
      carbsG: 56,
      fatG: 7,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'mix_peanut_banana_oats',
    title: 'Peanut & Banana Warm Oatmeal',
    cuisine: 'Mixed',
    mealSlot: 'Breakfast',
    baseServings: 2,
    prepMinutes: 10,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free'],
    ingredients: [
      { ingredientId: 'rolled_oats', quantity: 130, unit: 'g' },
      { ingredientId: 'banana', quantity: 2, unit: 'count' },
      { ingredientId: 'roasted_peanuts', quantity: 40, unit: 'g' },
    ],
    steps: [
      'Simmer rolled oats in water for 6 minutes until creamy.',
      'Top with sliced banana and crushed roasted peanuts.',
    ],
    nutritionPerServing: {
      calories: 365,
      proteinG: 12,
      carbsG: 54,
      fatG: 12,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'mix_garlic_chicken_rice_skillet',
    title: 'Garlic Chicken, Broccoli & Rice Skillet',
    cuisine: 'Other',
    mealSlot: 'Lunch',
    baseServings: 2,
    prepMinutes: 30,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'chicken_breast', quantity: 320, unit: 'g' },
      { ingredientId: 'broccoli', quantity: 240, unit: 'g' },
      { ingredientId: 'basmati_rice', quantity: 180, unit: 'g' },
      { ingredientId: 'garlic_bulb', quantity: 1, unit: 'count' },
      { ingredientId: 'vegetable_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Saute diced chicken breast with minced garlic in oil until golden.',
      'Steam broccoli florets and serve together over fluffy basmati rice.',
    ],
    nutritionPerServing: {
      calories: 525,
      proteinG: 42,
      carbsG: 56,
      fatG: 13,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'mix_roasted_cauliflower_chickpea_bowl',
    title: 'Roasted Cauliflower, Chickpea & Yogurt Bowl',
    cuisine: 'Mixed',
    mealSlot: 'Dinner',
    baseServings: 2,
    prepMinutes: 35,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'cauliflower', quantity: 300, unit: 'g' },
      { ingredientId: 'chickpeas_dry', quantity: 160, unit: 'g' },
      { ingredientId: 'plain_yogurt', quantity: 150, unit: 'g' },
      { ingredientId: 'spinach', quantity: 100, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 20, unit: 'ml' },
    ],
    steps: [
      'Roast cauliflower florets and cooked chickpeas in oil until browned.',
      'Serve over fresh spinach with a spoonful of cool plain yogurt.',
    ],
    nutritionPerServing: {
      calories: 445,
      proteinG: 20,
      carbsG: 56,
      fatG: 15,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'mix_peanut_yogurt_snack',
    title: 'Yogurt & Banana Snack Cup',
    cuisine: 'Mixed',
    mealSlot: 'Snacks',
    baseServings: 2,
    prepMinutes: 5,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'plain_yogurt', quantity: 250, unit: 'g' },
      { ingredientId: 'banana', quantity: 2, unit: 'count' },
      { ingredientId: 'roasted_peanuts', quantity: 40, unit: 'g' },
    ],
    steps: [
      'Spoon plain yogurt into two small bowls.',
      'Top with sliced banana and crushed roasted peanuts.',
    ],
    nutritionPerServing: null,
    sampleNote: 'Demonstration sample recipe; nutrition summary marked unavailable in sample catalogue.',
  },
  {
    id: 'mix_spiced_roasted_chickpeas',
    title: 'Crispy Pan-Toasted Chickpeas',
    cuisine: 'Indian',
    mealSlot: 'Snacks',
    baseServings: 2,
    prepMinutes: 15,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'chickpeas_dry', quantity: 150, unit: 'g' },
      { ingredientId: 'vegetable_oil', quantity: 15, unit: 'ml' },
    ],
    steps: [
      'Pat cooked chickpeas dry and toast in a skillet with oil for 10 minutes until crisp.',
    ],
    nutritionPerServing: {
      calories: 265,
      proteinG: 12,
      carbsG: 37,
      fatG: 8,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
  {
    id: 'mix_boiled_egg_tomato_plate',
    title: 'Soft-Boiled Eggs & Sliced Tomato Snack',
    cuisine: 'Bangladeshi',
    mealSlot: 'Snacks',
    baseServings: 2,
    prepMinutes: 12,
    spiceLevel: 'Mild',
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-free', 'Gluten-free'],
    ingredients: [
      { ingredientId: 'eggs', quantity: 2, unit: 'count' },
      { ingredientId: 'tomato', quantity: 150, unit: 'g' },
      { ingredientId: 'mustard_oil', quantity: 5, unit: 'ml' },
    ],
    steps: [
      'Boil eggs for 7 minutes, halve, and serve alongside sliced tomatoes drizzled with mustard oil.',
    ],
    nutritionPerServing: {
      calories: 115,
      proteinG: 7,
      carbsG: 4,
      fatG: 8,
    },
    sampleNote: 'Demonstration sample recipe with documented illustrative nutrition values.',
  },
];

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const SPICE_RANK: Record<SpiceLevel, number> = {
  Mild: 1,
  Medium: 2,
  Hot: 3,
  'Extra Hot': 4,
};

export function buildIngredientLookup(
  customIngredients: CanonicalIngredient[] = [],
): Map<string, CanonicalIngredient> {
  const map = new Map<string, CanonicalIngredient>();
  for (const ing of [...SAMPLE_INGREDIENTS, ...SOURCE_RECIPE_INGREDIENTS]) {
    map.set(ing.id, ing);
  }
  for (const ing of customIngredients) {
    map.set(ing.id, ing);
  }
  return map;
}

export function buildRecipeLookup(extraRecipes: DemoRecipe[] = []): Map<string, DemoRecipe> {
  const map = new Map<string, DemoRecipe>();
  for (const recipe of [...SAMPLE_RECIPES, ...SOURCE_PLANNABLE_RECIPES]) {
    map.set(recipe.id, recipe);
  }
  for (const recipe of extraRecipes) {
    map.set(recipe.id, recipe);
  }
  return map;
}

const EXCLUSION_ALIAS_IDS: Record<string, string[]> = {
  fish: ['salmon_fillet', 'cod_fillet'],
  salmon: ['salmon_fillet'],
  cod: ['cod_fillet'],
  shellfish: ['prawn_shrimp'],
  shrimp: ['prawn_shrimp'],
  prawn: ['prawn_shrimp'],
  prawns: ['prawn_shrimp'],
  seafood: ['prawn_shrimp', 'salmon_fillet', 'cod_fillet'],
  nut: ['roasted_peanuts'],
  nuts: ['roasted_peanuts'],
  peanut: ['roasted_peanuts'],
  peanuts: ['roasted_peanuts'],
  dairy: ['milk', 'plain_yogurt', 'cheddar_cheese'],
  milk: ['milk'],
  yogurt: ['plain_yogurt'],
  cheese: ['cheddar_cheese'],
  soy: ['soy_sauce', 'miso_paste', 'firm_tofu'],
  gluten: ['whole_wheat_atta', 'udon_noodles', 'soy_sauce', 'pasta_dry'],
  wheat: ['whole_wheat_atta', 'udon_noodles', 'pasta_dry'],
  beef: ['beef_strips'],
  chicken: ['chicken_breast', 'chicken_thigh'],
  poultry: ['chicken_breast', 'chicken_thigh'],
  egg: ['eggs'],
  eggs: ['eggs'],
  garlic: ['garlic_bulb'],
  onion: ['onion'],
  onions: ['onion'],
  tomato: ['tomato'],
  tomatoes: ['tomato'],
  potato: ['potato'],
  potatoes: ['potato'],
  broccoli: ['broccoli'],
  cauliflower: ['cauliflower'],
  spinach: ['spinach'],
  avocado: ['avocado'],
  beans: ['black_beans', 'chickpeas_dry'],
  lentils: ['red_lentils'],
};

export function ingredientMatchesExclusionTerm(
  rawTerm: string,
  ingredientId: string,
  ingName: string,
): boolean {
  const term = rawTerm.trim().toLowerCase();
  if (!term) return false;
  const lowerId = ingredientId.toLowerCase();
  const lowerName = ingName.toLowerCase();
  if (lowerName.includes(term) || lowerId.includes(term)) {
    return true;
  }
  const normalizedTerm = term.replace(/^no\s+/, '');
  if (normalizedTerm !== term && (lowerName.includes(normalizedTerm) || lowerId.includes(normalizedTerm))) {
    return true;
  }
  const aliases = EXCLUSION_ALIAS_IDS[normalizedTerm] ?? EXCLUSION_ALIAS_IDS[term];
  if (aliases && aliases.includes(lowerId)) {
    return true;
  }
  return false;
}

const MEAT_AND_POULTRY_IDS = new Set(['chicken_breast', 'chicken_thigh', 'beef_strips']);
const SEAFOOD_IDS = new Set(['salmon_fillet', 'cod_fillet', 'prawn_shrimp']);
const DAIRY_IDS = new Set(['milk', 'plain_yogurt', 'low_fat_yogurt_ml', 'milk_1_percent', 'cheddar_cheese']);
const GLUTEN_IDS = new Set(['whole_wheat_atta', 'udon_noodles', 'soy_sauce', 'pasta_dry']);

export function findRecipeRestrictionViolations(
  recipe: Pick<DemoRecipe, 'title' | 'dietaryTags' | 'ingredients' | 'steps'>,
  prefs: UserPreferences,
  ingLookup: Map<string, CanonicalIngredient> = buildIngredientLookup(),
): string[] {
  const violations: string[] = [];
  const excludedLower = prefs.allergiesExcluded
    .concat(prefs.dislikes)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const term of excludedLower) {
    for (const item of recipe.ingredients) {
      const ingName = ingLookup.get(item.ingredientId)?.name ?? item.ingredientId;
      if (ingredientMatchesExclusionTerm(term, item.ingredientId, ingName)) {
        violations.push(`Contains excluded ingredient "${ingName}" matching "${term}".`);
      }
    }
    const cleanTerm = term.replace(/^no\s+/, '');
    if (cleanTerm.length >= 3 && recipe.title.toLowerCase().includes(cleanTerm)) {
      violations.push(`Recipe title "${recipe.title}" references excluded term "${term}".`);
    }
  }

  for (const restriction of prefs.dietaryRestrictions) {
    const norm = restriction.trim().toLowerCase();
    if (!norm || norm === 'none') continue;
    if (norm.startsWith('no ')) {
      const target = norm.slice(3).trim();
      for (const item of recipe.ingredients) {
        const ingName = ingLookup.get(item.ingredientId)?.name ?? item.ingredientId;
        if (ingredientMatchesExclusionTerm(target, item.ingredientId, ingName)) {
          violations.push(`Violates restriction "${restriction}" via ingredient "${ingName}".`);
        }
      }
      continue;
    }

    if (norm === 'vegetarian' || norm === 'vegan') {
      for (const item of recipe.ingredients) {
        if (MEAT_AND_POULTRY_IDS.has(item.ingredientId) || SEAFOOD_IDS.has(item.ingredientId)) {
          violations.push(`Violates ${restriction} restriction with "${item.ingredientId}".`);
        }
        if (norm === 'vegan' && (DAIRY_IDS.has(item.ingredientId) || item.ingredientId === 'eggs')) {
          violations.push(`Violates Vegan restriction with "${item.ingredientId}".`);
        }
      }
    } else if (norm === 'pescatarian') {
      for (const item of recipe.ingredients) {
        if (MEAT_AND_POULTRY_IDS.has(item.ingredientId)) {
          violations.push(`Violates Pescatarian restriction with "${item.ingredientId}".`);
        }
      }
    } else if (norm === 'dairy-free' || norm === 'dairy free') {
      for (const item of recipe.ingredients) {
        if (DAIRY_IDS.has(item.ingredientId)) {
          violations.push(`Violates Dairy-free restriction with "${item.ingredientId}".`);
        }
      }
    } else if (norm === 'gluten-free' || norm === 'gluten free') {
      for (const item of recipe.ingredients) {
        if (GLUTEN_IDS.has(item.ingredientId)) {
          violations.push(`Violates Gluten-free restriction with "${item.ingredientId}".`);
        }
      }
    }
  }

  return Array.from(new Set(violations));
}

export function recipeMatchesPreferences(recipe: DemoRecipe, prefs: UserPreferences): boolean {
  // 1. Cuisine filter (strict unless 'Mixed' or empty without custom cuisines)
  const customCuisinesLower = (prefs.customCuisines ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const allowAnyCuisine =
    prefs.cuisines.includes('Mixed') ||
    (prefs.cuisines.length === 0 && customCuisinesLower.length === 0);

  if (!allowAnyCuisine) {
    const matchesStandard = prefs.cuisines.includes(recipe.cuisine);
    const matchesCustom = customCuisinesLower.includes(
      (recipe.customCuisineLabel ?? recipe.cuisine).toLowerCase(),
    );
    if (!matchesStandard && !matchesCustom) {
      return false;
    }
  }

  // 2. Cooking time limit
  if (recipe.prepMinutes > prefs.maxCookingMinutes) {
    return false;
  }

  // 3. Spice tolerance ceiling
  if (SPICE_RANK[recipe.spiceLevel] > SPICE_RANK[prefs.spiceLevel]) {
    return false;
  }

  // 4. Allergies / excluded ingredients / dislikes + structural ingredient checks
  const ingMap = buildIngredientLookup();
  if (findRecipeRestrictionViolations(recipe, prefs, ingMap).length > 0) {
    return false;
  }

  // 5. Dietary restriction tags on sample recipes
  for (const restriction of prefs.dietaryRestrictions) {
    const normalized = restriction.trim().toLowerCase();
    if (!normalized || normalized === 'none') continue;
    if (normalized.startsWith('no ')) continue;
    const hasTag = recipe.dietaryTags.some((t) => t.toLowerCase() === normalized);
    if (!hasTag) {
      return false;
    }
  }

  return true;
}

export interface SampleWeekPlanResult {
  events: PlannedCookingEvent[];
  notices: string[];
}

const SLOT_ORDER: Record<MealSlot, number> = {
  Breakfast: 0,
  Lunch: 1,
  Dinner: 2,
  Snacks: 3,
};

export function createSampleWeekPlan(
  prefs: UserPreferences,
  eventIdFactory: (index: number) => string,
  reservedCookedEvents: PlannedCookingEvent[] = [],
): SampleWeekPlanResult {
  const days = Math.max(1, Math.min(7, prefs.plannedDays || 5));
  const coverage: MealSlot[] = prefs.mealCoverage.length > 0 ? prefs.mealCoverage : ['Lunch', 'Dinner'];
  const servings = Math.max(1, prefs.peopleCount || 2);

  // Strictly respect ALL saved preferences — never silently drop restrictions or unselected cuisines
  const strictPool = SAMPLE_RECIPES.filter((r) => recipeMatchesPreferences(r, prefs));
  const recipesMap = buildRecipeLookup();

  const events: PlannedCookingEvent[] = [...reservedCookedEvents];
  const reservedKeys = new Set(reservedCookedEvents.map((e) => `${e.dayIndex}:${e.mealSlot}`));

  const usedRecipeIds = new Set<string>();
  const usageCount = new Map<string, number>();
  const lastRecipeBySlot = new Map<MealSlot, string>();
  const cuisineCount = new Map<CuisineOption, number>();

  for (const cooked of reservedCookedEvents) {
    usedRecipeIds.add(cooked.recipeId);
    usageCount.set(cooked.recipeId, (usageCount.get(cooked.recipeId) ?? 0) + 1);
    lastRecipeBySlot.set(cooked.mealSlot, cooked.recipeId);
    const r = recipesMap.get(cooked.recipeId);
    if (r) {
      cuisineCount.set(r.cuisine, (cuisineCount.get(r.cuisine) ?? 0) + 1);
    }
  }

  const repeatedBySlot = new Map<MealSlot, number>();
  const unfilledBySlot = new Map<MealSlot, number>();
  const slotAvailableCount = new Map<MealSlot, number>();

  for (const slot of coverage) {
    slotAvailableCount.set(
      slot,
      strictPool.filter((r) => r.mealSlot === slot).length,
    );
  }

  let counter = 0;

  for (let d = 0; d < days; d++) {
    const dayIndex = d + 1;
    const dayLabel = DAY_LABELS[d % DAY_LABELS.length];

    for (const slot of coverage) {
      if (reservedKeys.has(`${dayIndex}:${slot}`)) {
        continue;
      }

      const slotCandidates = strictPool.filter((r) => r.mealSlot === slot);

      if (slotCandidates.length === 0) {
        unfilledBySlot.set(slot, (unfilledBySlot.get(slot) ?? 0) + 1);
        continue;
      }

      const unused = slotCandidates.filter((r) => !usedRecipeIds.has(r.id));
      let poolForPick: DemoRecipe[];

      if (unused.length > 0) {
        poolForPick = unused;
      } else {
        // Catalogue has fewer matching recipes than days for this slot:
        // Pick least-used candidate, avoiding back-to-back repeats when > 1 match exists
        const lastInSlot = lastRecipeBySlot.get(slot);
        const nonAdjacent =
          slotCandidates.length > 1
            ? slotCandidates.filter((r) => r.id !== lastInSlot)
            : slotCandidates;
        const minUses = Math.min(...nonAdjacent.map((r) => usageCount.get(r.id) ?? 0));
        poolForPick = nonAdjacent.filter((r) => (usageCount.get(r.id) ?? 0) === minUses);
        repeatedBySlot.set(slot, (repeatedBySlot.get(slot) ?? 0) + 1);
      }

      // Balance across selected cuisines deterministically
      const sorted = [...poolForPick].sort((a, b) => {
        const ca = cuisineCount.get(a.cuisine) ?? 0;
        const cb = cuisineCount.get(b.cuisine) ?? 0;
        if (ca !== cb) return ca - cb;
        return 0;
      });

      const picked = sorted[0];
      counter += 1;

      usedRecipeIds.add(picked.id);
      usageCount.set(picked.id, (usageCount.get(picked.id) ?? 0) + 1);
      lastRecipeBySlot.set(slot, picked.id);
      cuisineCount.set(picked.cuisine, (cuisineCount.get(picked.cuisine) ?? 0) + 1);

      events.push({
        id: eventIdFactory(counter),
        dayIndex,
        dayLabel,
        mealSlot: slot,
        recipeId: picked.id,
        plannedServings: servings,
        status: 'planned',
      });
    }
  }

  events.sort(
    (a, b) => a.dayIndex - b.dayIndex || SLOT_ORDER[a.mealSlot] - SLOT_ORDER[b.mealSlot],
  );

  const notices: string[] = [];

  if (reservedCookedEvents.length > 0) {
    notices.push(
      `Preserved ${reservedCookedEvents.length} already-cooked meal record(s) from your cooking history and replaced un-cooked slots using your current saved preferences.`,
    );
  }

  for (const [slot, missingCount] of unfilledBySlot.entries()) {
    notices.push(
      `Sample catalogue limitation for ${slot}: 0 demonstration recipes matched all of your saved preferences (${prefs.cuisines.join(
        ', ',
      )} · max ${prefs.maxCookingMinutes} min · spice up to ${prefs.spiceLevel}${
        prefs.dietaryRestrictions.length > 0
          ? ` · ${prefs.dietaryRestrictions.join(', ')}`
          : ''
      }). Left ${missingCount} ${slot} slot(s) unscheduled instead of ignoring your restrictions.`,
    );
  }

  for (const [slot, repeatCount] of repeatedBySlot.entries()) {
    const avail = slotAvailableCount.get(slot) ?? 0;
    notices.push(
      `Sample catalogue limitation for ${slot}: only ${avail} demonstration recipe${
        avail === 1 ? '' : 's'
      } matched your saved filters for ${days} planned days, so ${repeatCount} ${slot} slot${
        repeatCount === 1 ? '' : 's'
      } repeat an existing match rather than violating your cuisines or restrictions.`,
    );
  }

  return { events, notices };
}
