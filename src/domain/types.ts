import type {
  ChatMessageTurn,
  PlanGenerationEvidence,
  PromptComparisonRun,
  ProposedWeeklyPlan,
} from './aiTypes.ts';

export type CanonicalUnit = 'g' | 'ml' | 'count';

export type SupportedInputUnit = 'g' | 'kg' | 'ml' | 'l' | 'count';

export type CuisineOption =
  | 'Bangladeshi'
  | 'Japanese'
  | 'Indian'
  | 'Mexican'
  | 'Italian'
  | 'Chinese'
  | 'Korean'
  | 'Mediterranean'
  | 'Other'
  | 'Mixed';

export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';

export type SpiceLevel = 'Mild' | 'Medium' | 'Hot' | 'Extra Hot';

export type CurrencyCode = 'USD' | 'BDT' | 'GBP' | 'EUR' | 'JPY' | 'INR';

export type DietaryGoal =
  | 'Balanced eating'
  | 'High protein'
  | 'Lighter meals'
  | 'Budget-friendly'
  | 'Home-style comfort';

export interface NutritionTargets {
  caloriesPerDay: number | null;
  proteinGPerDay: number | null;
  carbsGPerDay: number | null;
  fatGPerDay: number | null;
}

export interface LowStockThresholds {
  g: number;
  ml: number;
  count: number;
}

export interface UserPreferences {
  saved: boolean;
  cuisines: CuisineOption[];
  customCuisines?: string[];
  weeklyBudget: number | null;
  currency: CurrencyCode;
  peopleCount: number;
  plannedDays: number;
  mealCoverage: MealSlot[];
  dietaryGoal: DietaryGoal;
  dietaryRestrictions: string[];
  allergiesExcluded: string[];
  dislikes: string[];
  spiceLevel: SpiceLevel;
  maxCookingMinutes: number;
  nutritionTargets: NutritionTargets;
  lowStockThresholds: LowStockThresholds;
  expiryWarningDays: number;
  updatedAt: string | null;
}

export interface CanonicalIngredient {
  id: string;
  name: string;
  canonicalUnit: CanonicalUnit;
  category: string;
  samplePackageSize?: number;
  samplePackagePriceUsd?: number;
  sampleUnitValueUsd?: number;
}

export interface RecipeIngredient {
  ingredientId: string;
  quantity: number;
  unit: SupportedInputUnit;
}

export interface NutritionPerServing {
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export type RecipeOriginType = 'sample' | 'source_based' | 'ai_adapted' | 'ai_generated';

export type RecipeNutritionStatus =
  | 'sample'
  | 'source_verified'
  | 'estimated_ai'
  | 'partial'
  | 'unknown';

export interface RecipeSourceRef {
  docId: string;
  title: string;
  publisher: string;
  url: string;
  accessedAt: string;
}

export interface DemoRecipe {
  id: string;
  title: string;
  cuisine: CuisineOption;
  customCuisineLabel?: string;
  mealSlot: MealSlot;
  baseServings: number;
  prepMinutes: number;
  spiceLevel: SpiceLevel;
  dietaryTags: string[];
  ingredients: RecipeIngredient[];
  steps: string[];
  nutritionPerServing: NutritionPerServing | null;
  sampleNote: string;
  originType?: RecipeOriginType;
  supportingSourceIds?: string[];
  supportingSources?: RecipeSourceRef[];
  originNote?: string;
  nutritionStatus?: RecipeNutritionStatus;
  nutritionSourceNote?: string;
}

export interface PlannedCookingEvent {
  id: string;
  dayIndex: number;
  dayLabel: string;
  mealSlot: MealSlot;
  recipeId: string;
  plannedServings: number;
  status: 'planned' | 'cooked';
  cookedAt?: string;
  actualServingsProduced?: number;
  servingsEatenAtCook?: number;
  lastConfirmationId?: string;
  undoAvailable?: boolean;
  undoneAt?: string;
}

export interface InventoryLot {
  lotId: string;
  ingredientId: string;
  canonicalUnit: CanonicalUnit;
  initialQty: number;
  remainingQty: number;
  purchaseDate: string;
  expiryDate: string | null;
  totalPrice: number | null;
  currency: CurrencyCode;
  source: 'purchase' | 'quick_add' | 'import';
  purchaseConfirmationId?: string;
  createdAt: string;
}

export interface LotDeductionRecord {
  lotId: string;
  deductedQty: number;
}

export type InventoryTransactionType =
  | 'PURCHASE'
  | 'COOK_DEDUCT'
  | 'COOK_UNDO'
  | 'QUICK_ADD'
  | 'CORRECTION'
  | 'USED_ELSEWHERE'
  | 'DISCARD'
  | 'TRANSACTION_UNDO';

export interface InventoryTransaction {
  transactionId: string;
  type: InventoryTransactionType;
  timestamp: string;
  ingredientId: string;
  canonicalUnit: CanonicalUnit;
  deltaQty: number;
  balanceBefore: number;
  balanceAfter: number;
  lotId?: string;
  lotDeductions?: LotDeductionRecord[];
  referenceId?: string;
  note: string;
  undoneByTransactionId?: string;
}

export interface LeftoverPortionBatch {
  batchId: string;
  cookingEventId: string;
  recipeId: string;
  recipeTitle: string;
  portionsProduced: number;
  portionsRemaining: number;
  cookedDate: string;
  createdAt: string;
}

export interface PurchaseReceiptItem {
  ingredientId: string;
  ingredientName: string;
  lotId: string;
  addedQty: number;
  canonicalUnit: CanonicalUnit;
  balanceBefore: number;
  balanceAfter: number;
  totalPrice: number | null;
  expiryDate: string | null;
}

export interface PurchaseReceipt {
  purchaseConfirmationId: string;
  confirmedAt: string;
  items: PurchaseReceiptItem[];
}

export interface AppNotification {
  id: string;
  issueKey: string;
  kind: 'low_stock' | 'expiring_soon' | 'expired';
  ingredientId: string;
  lotId?: string;
  title: string;
  message: string;
  read: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HaulEState {
  schemaVersion: 1;
  preferences: UserPreferences;
  planLoadedAt: string | null;
  planPreferencesSnapshotUpdatedAt: string | null;
  planNotices?: string[];
  customIngredients: CanonicalIngredient[];
  generatedRecipes?: DemoRecipe[];
  proposedPlan?: ProposedWeeklyPlan | null;
  lastPlanEvidence?: PlanGenerationEvidence | null;
  chatHistory?: ChatMessageTurn[];
  lastPromptComparison?: PromptComparisonRun | null;
  plannedEvents: PlannedCookingEvent[];
  lots: InventoryLot[];
  transactions: InventoryTransaction[];
  processedPurchaseIds: string[];
  processedCookingIds: string[];
  undoneCookingIds: string[];
  processedAiProposalIds?: string[];
  leftovers: LeftoverPortionBatch[];
  lastPurchaseReceipt: PurchaseReceipt | null;
  notifications: AppNotification[];
}
