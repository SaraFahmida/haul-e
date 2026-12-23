import type {
  CanonicalIngredient,
  DemoRecipe,
  HaulEState,
  MealSlot,
  PlannedCookingEvent,
  RecipeIngredient,
  SupportedInputUnit,
  UserPreferences,
} from './types.ts';
import type { ConfirmGroceryPurchaseInput } from './grocery.ts';

export type RagCategory =
  | 'A_RECIPE'
  | 'B_FOOD_SAFETY'
  | 'C_SUBSTITUTION'
  | 'D_CUISINE_TECHNIQUE';

export interface CorpusDocumentRecord {
  docId: string;
  category: RagCategory;
  categoryLabel: string;
  title: string;
  publisher: string;
  url: string;
  accessedAt: string;
  reuseLicenseNotes: string;
  statusNote?: string;
  cuisineTags?: string[];
  content: string;
}

export interface RetrievedSourceChunk {
  docId: string;
  category: RagCategory;
  categoryLabel: string;
  title: string;
  publisher: string;
  url: string;
  accessedAt: string;
  reuseLicenseNotes: string;
  statusNote?: string;
  cuisineTags?: string[];
  /** Concise UI snippet for display cards. */
  excerpt: string;
  /** Full un-truncated reference text passed to Gemini tools and planner grounding. */
  content: string;
  similarityScore: number;
}

export interface TokenUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  thoughtsTokenCount?: number;
}

export type ValidationOutcome = 'passed' | 'passed_after_repair' | 'failed';

export interface PlanGenerationEvidence {
  generatedAt: string;
  promptVersion: 'initial' | 'refined' | 'final';
  model: string;
  embeddingModel: string;
  retrievalQuery: string;
  retrievedDocs: RetrievedSourceChunk[];
  usedRetrievedContext: boolean;
  validationOutcome: ValidationOutcome;
  repairAttempted: boolean;
  validationIssuesFixed: string[];
  warnings: string[];
  usageMetadata: TokenUsageMetadata | null;
  cachedHit: boolean;
}

export interface ProposedWeeklyPlan {
  proposalId: string;
  createdAt: string;
  preferencesSnapshotUpdatedAt: string | null;
  events: PlannedCookingEvent[];
  recipes: DemoRecipe[];
  newCustomIngredients: CanonicalIngredient[];
  notices: string[];
  evidence: PlanGenerationEvidence;
}

export type ChatRoute =
  | 'food_safety'
  | 'substitution'
  | 'inventory'
  | 'creative_cooking'
  | 'agent_tools';

export type ChatResponseOrigin =
  | 'source_grounded'
  | 'inventory_grounded'
  | 'ai_generated'
  | 'insufficient_evidence';

export interface SuggestedNavigationAction {
  label: string;
  target: 'preferences' | 'plan' | 'groceries' | 'cook' | 'kitchen';
}

export interface AgentActivityEntry {
  callId?: string;
  toolName: string;
  args: Record<string, unknown>;
  resultSummary: string;
  resultData?: unknown;
  ok: boolean;
  durationMs: number;
}

export type ChatProposalStatus = 'pending' | 'confirmed' | 'cancelled' | 'stale';

interface ChatProposalBase {
  proposalId: string;
  status: ChatProposalStatus;
  title: string;
  summary: string;
  createdAt: string;
  stateSnapshotVersion: string;
  resolutionNote?: string;
}

export interface PurchaseProposalCard extends ChatProposalBase {
  kind: 'purchase';
  payload: ConfirmGroceryPurchaseInput;
  displayItems: Array<{
    ingredientId: string;
    ingredientName: string;
    quantity: number;
    unit: SupportedInputUnit;
    purchaseDate: string;
    expiryDate: string | null;
    totalPrice: number | null;
  }>;
}

export interface StockCorrectionProposalCard extends ChatProposalBase {
  kind: 'stock_correction';
  actionType: 'quick_add' | 'correct_stock' | 'used_elsewhere' | 'discard_lot';
  ingredientId: string;
  ingredientName: string;
  lotId?: string;
  quantity?: number;
  newQuantity?: number;
  unit?: SupportedInputUnit;
  purchaseDate?: string;
  expiryDate?: string | null;
  note?: string;
}

export interface CookProposalCard extends ChatProposalBase {
  kind: 'cook';
  recipeTitle: string;
  dayLabel: string;
  mealSlot: MealSlot;
  payload: {
    cookingEventId: string;
    actualServingsProduced: number;
    servingsEatenAtCook: number;
    ingredients: RecipeIngredient[];
  };
}

export interface ReplaceMealProposalCard extends ChatProposalBase {
  kind: 'replace_meal';
  targetEventId: string;
  dayIndex: number;
  dayLabel: string;
  mealSlot: MealSlot;
  previousRecipeTitle: string;
  newRecipe: DemoRecipe;
  newCustomIngredients: CanonicalIngredient[];
  evidence?: PlanGenerationEvidence;
}

export interface WeeklyPlanProposalCard extends ChatProposalBase {
  kind: 'weekly_plan';
  proposedPlan: ProposedWeeklyPlan;
}

export type ChatProposalCard =
  | PurchaseProposalCard
  | StockCorrectionProposalCard
  | CookProposalCard
  | ReplaceMealProposalCard
  | WeeklyPlanProposalCard;

export interface ChatMessageTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  route?: ChatRoute;
  responseOrigin?: ChatResponseOrigin;
  citations?: RetrievedSourceChunk[];
  suggestedActions?: SuggestedNavigationAction[];
  agentActivity?: AgentActivityEntry[];
  proposals?: ChatProposalCard[];
  failedStep?: string;
  model?: string;
  embeddingModel?: string;
  usageMetadata?: TokenUsageMetadata | null;
  error?: string;
}

export interface PromptVersionRunResult {
  version: 'initial' | 'refined' | 'final' | 'few_shot';
  label: string;
  promptSummary: string;
  exampleCount?: number;
  promptText?: { systemInstruction: string; userPrompt: string };
  rawOutputs?: unknown[];
  valid: boolean;
  repairNeeded: boolean;
  exclusionViolations: string[];
  uniqueMealCount: number;
  totalMeals: number;
  originBreakdown: {
    source_based: number;
    ai_adapted: number;
    ai_generated: number;
  };
  sampleMealTitles: string[];
  validationErrors: string[];
  measuredNotes: string[];
  usageMetadata: TokenUsageMetadata | null;
  latencyMs: number;
}

export interface PromptComparisonRun {
  comparisonMode?: 'evolution' | 'shots';
  repairPolicy?: string;
  runId: string;
  ranAt: string;
  scenarioSummary: string;
  model: string;
  embeddingModel: string;
  retrievedDocs: RetrievedSourceChunk[];
  versions: PromptVersionRunResult[];
}

export interface CompactInventoryItem {
  ingredientId: string;
  name: string;
  availableQty: number;
  canonicalUnit: 'g' | 'ml' | 'count';
  earliestExpiryDate: string | null;
  expiringSoon: boolean;
}

export interface AiPlanGenerateRequest {
  preferences: UserPreferences;
  customIngredients: CanonicalIngredient[];
  availableStock: CompactInventoryItem[];
  reservedCookedSlots: Array<{
    dayIndex: number;
    mealSlot: MealSlot;
    recipeId: string;
    recipeTitle: string;
  }>;
  forceFresh?: boolean;
}

export interface AiPlanReplaceMealRequest {
  preferences: UserPreferences;
  customIngredients: CanonicalIngredient[];
  availableStock: CompactInventoryItem[];
  targetEvent: {
    eventId: string;
    dayIndex: number;
    dayLabel: string;
    mealSlot: MealSlot;
    plannedServings: number;
    currentRecipeId: string;
    currentRecipeTitle: string;
  };
  existingPlanRecipeTitles: string[];
}

export interface AiChatRequest {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  preferences: UserPreferences;
  availableStock: CompactInventoryItem[];
  currentLocalDate?: string;
  currentLocalTime?: string;
  timeZone?: string;
  stateSnapshot?: HaulEState;
  selectedRecipe?: {
    id: string;
    title: string;
    cuisine: string;
    mealSlot: MealSlot;
    baseServings?: number;
    prepMinutes?: number;
    originType?: string;
    ingredientsSummary: string[];
    steps?: string[];
  } | null;
}
