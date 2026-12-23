import type { CanonicalIngredient, DemoRecipe } from '../domain/types.ts';
import type { VerifiedRecipe } from './types.ts';

export const SOURCE_RECIPE_INGREDIENTS: CanonicalIngredient[] = [
  { id: 'milk_1_percent', name: '1%-fat milk', canonicalUnit: 'ml', category: 'Dairy & Eggs' },
  {
    "id": "red_pepper_whole",
    "name": "Red pepper (whole)",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "yellow_pepper_whole",
    "name": "Yellow pepper (whole)",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "spring_onion",
    "name": "Spring onions",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "black_pepper_pinch",
    "name": "Black pepper (pinch portions)",
    "canonicalUnit": "count",
    "category": "Spices & Aromatics"
  },
  {
    "id": "low_fat_yogurt_ml",
    "name": "Low-fat natural yoghurt (measured by volume)",
    "canonicalUnit": "ml",
    "category": "Dairy & Eggs"
  },
  {
    "id": "apple_whole",
    "name": "Apple (whole)",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "raspberries",
    "name": "Raspberries",
    "canonicalUnit": "g",
    "category": "Produce"
  },
  {
    "id": "water",
    "name": "Water",
    "canonicalUnit": "ml",
    "category": "Pantry & Oils"
  },
  {
    "id": "mung_dhal",
    "name": "Split mung dhal",
    "canonicalUnit": "g",
    "category": "Protein"
  },
  {
    "id": "onion_whole",
    "name": "Large onion (whole)",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "garlic_clove",
    "name": "Garlic cloves",
    "canonicalUnit": "count",
    "category": "Spices & Aromatics"
  },
  {
    "id": "green_chilli_whole",
    "name": "Green chillies (whole)",
    "canonicalUnit": "count",
    "category": "Produce"
  },
  {
    "id": "rapeseed_oil",
    "name": "Rapeseed oil",
    "canonicalUnit": "ml",
    "category": "Pantry & Oils"
  },
  {
    "id": "turmeric_ml",
    "name": "Ground turmeric (measured by volume)",
    "canonicalUnit": "ml",
    "category": "Spices & Aromatics"
  },
  {
    "id": "cumin_seeds_ml",
    "name": "Cumin seeds (measured by volume)",
    "canonicalUnit": "ml",
    "category": "Spices & Aromatics"
  }
];

export const SOURCE_CHECKED_RECIPES: VerifiedRecipe[] = [
  {
    "knowledgeBaseType": "source_checked",
    "servings": 4,
    "dietaryAndAllergens": {
      "dietaryStatus": "unknown",
      "confirmedDietaryTags": [],
      "allergenStatus": "unknown",
      "containsAllergens": [],
      "notes": "Ingredient list is available for review; no certified dietary or allergen-free claim."
    },
    "nutrition": {
      "status": "unknown",
      "servingBasis": null,
      "sourceAttribution": null,
      "calories": null,
      "proteinG": null,
      "carbsG": null,
      "fatG": null,
      "notes": "Publisher nutrition is not independently recalculated for the app adaptation."
    },
    "id": "src_nhs_traffic_light_omelettes",
    "title": "Traffic light omelettes",
    "cuisine": "Other",
    "mealCategory": "Lunch",
    "cookingTimeMinutes": 25,
    "spiceLevel": "Mild",
    "ingredients": [
      {
        "ingredientId": "vegetable_oil",
        "quantity": 10,
        "unit": "ml",
        "sourceOriginalText": "2 teaspoons vegetable oil"
      },
      {
        "ingredientId": "red_pepper_whole",
        "quantity": 1,
        "unit": "count",
        "sourceOriginalText": "1 red pepper"
      },
      {
        "ingredientId": "yellow_pepper_whole",
        "quantity": 1,
        "unit": "count",
        "sourceOriginalText": "1 yellow pepper"
      },
      {
        "ingredientId": "spring_onion",
        "quantity": 6,
        "unit": "count",
        "sourceOriginalText": "6 spring onions"
      },
      {
        "ingredientId": "eggs",
        "quantity": 8,
        "unit": "count",
        "sourceOriginalText": "8 eggs"
      },
      {
        "ingredientId": "milk_1_percent",
        "quantity": 60,
        "unit": "ml",
        "sourceOriginalText": "4 tablespoons 1%-fat milk"
      },
      {
        "ingredientId": "black_pepper_pinch",
        "quantity": 1,
        "unit": "count",
        "sourceOriginalText": "1 pinch ground black pepper"
      }
    ],
    "steps": [
      "Soften chopped peppers and spring onions in half the oil for 3-4 minutes; transfer to a bowl and preheat the grill.",
      "Whisk eggs with 1%-fat milk. Use the remaining oil across four omelettes; set one quarter of the egg mixture in the pan for 1-2 minutes.",
      "Add one quarter of the vegetables and grill for 1-2 minutes until set. Repeat for four portions and season with pepper."
    ],
    "source": {
      "title": "Traffic light omelettes",
      "publisher": "NHS Healthier Families",
      "url": "https://www.nhs.uk/healthier-families/recipes/vegetable-omelettes/",
      "accessedAt": "2026-12-07",
      "reuseLicenseNotes": "Contains public sector information licensed under the Open Government Licence v3.0. https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/ . Haul-E adaptation; no NHS endorsement. Original page linked for comparison; no images reused."
    },
    "provenance": {
      "sourcedFacts": [
        "Source lists four servings and the ingredient quantities retained in sourceOriginalText.",
        "Preparation sequence checked against the linked recipe page."
      ],
      "adaptationStatus": "adapted_for_haul_e",
      "projectAdaptations": [
        "Paraphrased method; total time includes 10 minutes preparation plus 15 cooking.",
        "Metric kitchen convention: teaspoon = 5 ml; tablespoon = 15 ml. No volume-to-mass conversion.",
        "Whole peppers and spring onions stay counted; one count of pepper seasoning means one pinch, not one gram. Optional toast is excluded.",
        "1%-fat milk uses a separate ingredient ID from whole milk. Spice rating is a project label."
      ],
      "verifiedAt": "2026-12-07",
      "verifiedBy": "AI-assisted source comparison; human sign-off pending",
      "reviewStatus": "source_checked"
    }
  },
  {
    "knowledgeBaseType": "source_checked",
    "servings": 4,
    "dietaryAndAllergens": {
      "dietaryStatus": "unknown",
      "confirmedDietaryTags": [],
      "allergenStatus": "unknown",
      "containsAllergens": [],
      "notes": "Ingredient list is available for review; no certified dietary or allergen-free claim."
    },
    "nutrition": {
      "status": "unknown",
      "servingBasis": null,
      "sourceAttribution": null,
      "calories": null,
      "proteinG": null,
      "carbsG": null,
      "fatG": null,
      "notes": "Publisher nutrition is not independently recalculated for the app adaptation."
    },
    "id": "src_nhs_three_bears_breakfast",
    "title": "Three bears breakfast",
    "cuisine": "Other",
    "mealCategory": "Breakfast",
    "cookingTimeMinutes": 13,
    "spiceLevel": "Mild",
    "ingredients": [
      {
        "ingredientId": "rolled_oats",
        "quantity": 200,
        "unit": "g",
        "sourceOriginalText": "200g high-fibre porridge oats"
      },
      {
        "ingredientId": "milk_1_percent",
        "quantity": 1000,
        "unit": "ml",
        "sourceOriginalText": "1 litre 1%-fat milk"
      },
      {
        "ingredientId": "water",
        "quantity": 80,
        "unit": "ml",
        "sourceOriginalText": "80ml cold water"
      },
      {
        "ingredientId": "low_fat_yogurt_ml",
        "quantity": 60,
        "unit": "ml",
        "sourceOriginalText": "4 tablespoons low-fat natural yoghurt"
      },
      {
        "ingredientId": "apple_whole",
        "quantity": 1,
        "unit": "count",
        "sourceOriginalText": "1 apple"
      },
      {
        "ingredientId": "raspberries",
        "quantity": 40,
        "unit": "g",
        "sourceOriginalText": "40g raspberries"
      }
    ],
    "steps": [
      "Stir oats, 1%-fat milk and water over heat until thickened; lower the heat and stir for another 3-4 minutes.",
      "Divide into four bowls. Add low-fat yoghurt, sliced cored apple and thawed raspberries; serve promptly."
    ],
    "source": {
      "title": "Three bears breakfast",
      "publisher": "NHS Healthier Families",
      "url": "https://www.nhs.uk/healthier-families/recipes/three-bears-breakfast/",
      "accessedAt": "2026-12-07",
      "reuseLicenseNotes": "Contains public sector information licensed under the Open Government Licence v3.0. https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/ . Haul-E adaptation; no NHS endorsement. Original page linked for comparison; no images reused."
    },
    "provenance": {
      "sourcedFacts": [
        "Source lists four servings and the ingredient quantities retained in sourceOriginalText.",
        "Preparation sequence checked against the linked recipe page."
      ],
      "adaptationStatus": "adapted_for_haul_e",
      "projectAdaptations": [
        "Paraphrased method; total time includes 5 minutes preparation plus 8 cooking.",
        "One litre = 1000 ml; four metric tablespoons = 60 ml. Yoghurt remains a volume ingredient, separate from gram-based stock.",
        "Oats map to rolled_oats; use high-fibre porridge oats and 1%-fat milk to match the original. Spice rating is a project label."
      ],
      "verifiedAt": "2026-12-07",
      "verifiedBy": "AI-assisted source comparison; human sign-off pending",
      "reviewStatus": "source_checked"
    }
  },
  {
    "knowledgeBaseType": "source_checked",
    "servings": 4,
    "dietaryAndAllergens": {
      "dietaryStatus": "unknown",
      "confirmedDietaryTags": [],
      "allergenStatus": "unknown",
      "containsAllergens": [],
      "notes": "Ingredient list is available for review; no certified dietary or allergen-free claim."
    },
    "nutrition": {
      "status": "unknown",
      "servingBasis": null,
      "sourceAttribution": null,
      "calories": null,
      "proteinG": null,
      "carbsG": null,
      "fatG": null,
      "notes": "Publisher nutrition is not independently recalculated for the app adaptation."
    },
    "id": "src_nhs_panjabi_dhal",
    "title": "Panjabi dhal",
    "cuisine": "Indian",
    "mealCategory": "Dinner",
    "cookingTimeMinutes": 30,
    "spiceLevel": "Hot",
    "ingredients": [
      {
        "ingredientId": "red_lentils",
        "quantity": 50,
        "unit": "g",
        "sourceOriginalText": "50g red split lentils"
      },
      {
        "ingredientId": "mung_dhal",
        "quantity": 170,
        "unit": "g",
        "sourceOriginalText": "170g split mung dhal"
      },
      {
        "ingredientId": "water",
        "quantity": 1500,
        "unit": "ml",
        "sourceOriginalText": "1.5 litres water"
      },
      {
        "ingredientId": "onion_whole",
        "quantity": 1,
        "unit": "count",
        "sourceOriginalText": "1 large onion"
      },
      {
        "ingredientId": "garlic_clove",
        "quantity": 4,
        "unit": "count",
        "sourceOriginalText": "4 garlic cloves"
      },
      {
        "ingredientId": "green_chilli_whole",
        "quantity": 4,
        "unit": "count",
        "sourceOriginalText": "4 green chillies"
      },
      {
        "ingredientId": "rapeseed_oil",
        "quantity": 30,
        "unit": "ml",
        "sourceOriginalText": "30ml rapeseed oil"
      },
      {
        "ingredientId": "turmeric_ml",
        "quantity": 7.5,
        "unit": "ml",
        "sourceOriginalText": "1.5 teaspoons turmeric"
      },
      {
        "ingredientId": "cumin_seeds_ml",
        "quantity": 5,
        "unit": "ml",
        "sourceOriginalText": "1 teaspoon cumin seeds"
      }
    ],
    "steps": [
      "Rinse the pulses. Heat them with water and turmeric, bring to a boil, then partially cover and simmer about 15 minutes.",
      "Heat rapeseed oil, briefly fry cumin seeds, then soften chopped onion and garlic for about 5 minutes. Add chopped chillies and cook a little longer.",
      "Stir the fried mixture into the pulses, heat through to boiling, then remove from the heat and allow to cool slightly before serving."
    ],
    "source": {
      "title": "Panjabi dhal",
      "publisher": "NHS Healthier Families",
      "url": "https://www.nhs.uk/healthier-families/recipes/panjabi-dhal/",
      "accessedAt": "2026-12-07",
      "reuseLicenseNotes": "Contains public sector information licensed under the Open Government Licence v3.0. https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/ . Haul-E adaptation; no NHS endorsement. Original page linked for comparison; no images reused."
    },
    "provenance": {
      "sourcedFacts": [
        "Source lists four servings and the ingredient quantities retained in sourceOriginalText.",
        "Preparation sequence checked against the linked recipe page."
      ],
      "adaptationStatus": "adapted_for_haul_e",
      "projectAdaptations": [
        "Paraphrased method; 5 minutes preparation plus 25 cooking. Optional salt and unquantified coriander garnish are omitted. Rice, chapati and yoghurt accompaniments are not part of this record.",
        "Teaspoon = 5 ml; turmeric and cumin remain volumetric ingredients. Whole onion/cloves/chillies remain counted; no guessed gram weights.",
        "Indian is the project cuisine category; Hot is a conservative project label, not a source measurement. Nutrition stays unknown after omissions."
      ],
      "verifiedAt": "2026-12-07",
      "verifiedBy": "AI-assisted source comparison; human sign-off pending",
      "reviewStatus": "source_checked"
    }
  }
];

export const SOURCE_PLANNABLE_RECIPES: DemoRecipe[] = SOURCE_CHECKED_RECIPES.map((r) => ({
  id: r.id, title: r.title, cuisine: r.cuisine, mealSlot: r.mealCategory,
  baseServings: r.servings, prepMinutes: r.cookingTimeMinutes,
  spiceLevel: r.spiceLevel === 'Hot' ? 'Hot' : 'Mild', dietaryTags: [],
  ingredients: r.ingredients.map(({ ingredientId, quantity, unit }) => ({ ingredientId, quantity, unit })),
  steps: r.steps, nutritionPerServing: null, nutritionStatus: 'unknown',
  sampleNote: 'Source-checked adaptation; nutrition and dietary suitability are not certified.',
  originType: 'source_based', supportingSourceIds: [r.id],
  supportingSources: [{ docId: r.id, ...r.source }],
  originNote: 'Haul-E source-checked adaptation. ' + r.provenance.projectAdaptations.join(' '),
}));
