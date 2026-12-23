import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AgentActivityEntry,
  ChatMessageTurn,
  ChatProposalCard,
  ChatResponseOrigin,
  ChatRoute,
  SuggestedNavigationAction,
} from '../domain/aiTypes';
import type { MealSlot } from '../domain/types';
import { MarkdownText } from './MarkdownText';

export interface SelectedRecipeContext {
  id: string;
  title: string;
  cuisine: string;
  mealSlot: MealSlot;
  baseServings?: number;
  prepMinutes?: number;
  originType?: string;
  ingredientsSummary: string[];
  steps?: string[];
}

interface AskHaulEPanelProps {
  open: boolean;
  messages: ChatMessageTurn[];
  selectedRecipe: SelectedRecipeContext | null;
  isSending: boolean;
  errorMsg: string | null;
  failedStep?: string | null;
  onClose: () => void;
  onClearSelectedRecipe: () => void;
  onSendQuestion: (question: string) => void;
  onClearHistory: () => void;
  onNavigateTarget: (target: SuggestedNavigationAction['target']) => void;
  onConfirmProposal: (turnId: string, proposalId: string) => void;
  onCancelProposal: (turnId: string, proposalId: string) => void;
}

const QUICK_QUESTIONS = [
  'How can I defrost chicken quickly?',
  'What can replace yogurt in this recipe?',
  'What can I cook with my current ingredients?',
  'Suggest a Mexican-style dinner.',
];

const ROUTE_LABELS: Record<ChatRoute, string> = {
  food_safety: 'Food Safety',
  substitution: 'Substitution',
  inventory: 'Current Kitchen',
  creative_cooking: 'Meal Ideas',
  agent_tools: 'Kitchen Assistant',
};

const ORIGIN_BADGE: Record<ChatResponseOrigin, { label: string; className: string }> = {
  source_grounded: {
    label: 'Source-supported',
    className: 'bg-[#EAF2EC] text-[#143022] border-[#1E4431]/25',
  },
  inventory_grounded: {
    label: 'Kitchen-grounded',
    className: 'bg-[#EAF2EC] text-[#143022] border-[#1E4431]/25',
  },
  ai_generated: {
    label: 'AI-generated suggestion',
    className: 'bg-[#F9EDE6] text-[#7D3512] border-[#C86432]/30',
  },
  insufficient_evidence: {
    label: 'Insufficient evidence',
    className: 'bg-[#F3EDE2] text-[#55645A] border-[#E2DBD0]',
  },
};

const PROPOSAL_KIND_LABEL: Record<ChatProposalCard['kind'], string> = {
  purchase: 'Grocery Purchase Proposal',
  stock_correction: 'Inventory Adjustment Proposal',
  cook: 'Cook Meal Proposal',
  replace_meal: 'Replace Meal Proposal',
  weekly_plan: 'AI Weekly Plan Proposal',
};

function AgentActivitySection({ entries }: { entries: AgentActivityEntry[] }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-t border-[#F3EDE2] pt-2.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium text-[#55645A] hover:text-[#1A2820]"
      >
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="h-3 w-3 shrink-0" />
          <span>
            Agent activity ({entries.length} tool call{entries.length === 1 ? '' : 's'})
          </span>
        </span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>

      {expanded && (
        <ul className="mt-2 space-y-2">
          {entries.map((entry, idx) => (
            <li
              key={`${entry.toolName}_${idx}`}
              className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-[11px] space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#143022]">{entry.toolName}</span>
                <span className="inline-flex items-center gap-2 font-mono tabular-nums text-[10px]">
                  <span className={entry.ok ? 'text-[#1E4431]' : 'text-[#7D3512]'}>
                    {entry.ok ? 'OK' : 'Failed'}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[#55645A]">
                    <Clock className="h-2.5 w-2.5" />
                    {entry.durationMs} ms
                  </span>
                </span>
              </div>
              <p className="text-[#55645A] break-all font-mono text-[10px]">
                Args: {JSON.stringify(entry.args)}
              </p>
              <p className="text-[#1A2820]">{entry.resultSummary}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProposalCardView({
  card,
  onConfirm,
  onCancel,
}: {
  card: ChatProposalCard;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3.5 space-y-2.5 text-xs"
      data-proposal-id={card.proposalId}
      data-proposal-status={card.status}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium text-[#55645A]">
            {PROPOSAL_KIND_LABEL[card.kind]}
          </p>
          <p className="font-display text-sm font-semibold text-[#1A2820] mt-0.5">{card.title}</p>
        </div>
        <span className="text-[11px] font-medium text-[#55645A] shrink-0">
          {card.status === 'pending'
            ? 'Needs confirmation'
            : card.status === 'confirmed'
              ? 'Confirmed'
              : card.status === 'stale'
                ? 'Stale'
                : 'Cancelled'}
        </span>
      </div>

      <p className="text-[#55645A] leading-relaxed">{card.summary}</p>

      {card.kind === 'purchase' && (
        <ul className="space-y-1 border-t border-[#E2DBD0] pt-2 text-[11px] text-[#1A2820]">
          {card.displayItems.map((item, idx) => (
            <li key={`${item.ingredientId}_${idx}`} className="flex justify-between gap-2 tabular-nums">
              <span>{item.ingredientName}</span>
              <span className="font-medium">
                {item.quantity} {item.unit} ({item.purchaseDate})
              </span>
            </li>
          ))}
        </ul>
      )}

      {card.kind === 'replace_meal' && (
        <div className="border-t border-[#E2DBD0] pt-2 text-[11px] text-[#55645A] space-y-0.5">
          <p>
            <span className="font-medium text-[#1A2820]">New dish:</span> {card.newRecipe.title}
          </p>
          <p>
            Origin: {card.newRecipe.originType ?? 'ai_generated'} · {card.newRecipe.prepMinutes} min
          </p>
        </div>
      )}

      {card.kind === 'weekly_plan' && (
        <ul className="border-t border-[#E2DBD0] pt-2 text-[11px] text-[#55645A] space-y-0.5">
          {card.proposedPlan.events.slice(0, 6).map((ev) => {
            const rec = card.proposedPlan.recipes.find((r) => r.id === ev.recipeId);
            return (
              <li key={ev.id}>
                {ev.dayLabel} {ev.mealSlot}: {rec?.title ?? ev.recipeId}
              </li>
            );
          })}
          {card.proposedPlan.events.length > 6 && (
            <li>...and {card.proposedPlan.events.length - 6} more meal(s)</li>
          )}
        </ul>
      )}

      {card.status === 'pending' && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4431] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
          >
            <Check className="h-3.5 w-3.5" />
            Confirm
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E2DBD0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#55645A] hover:text-[#1A2820]"
          >
            Cancel
          </button>
        </div>
      )}

      {card.status === 'confirmed' && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#143022]">
          <Check className="h-3.5 w-3.5 text-[#1E4431]" />
          <span>{card.resolutionNote || 'Confirmed and saved to Haul-E.'}</span>
        </div>
      )}

      {card.status === 'cancelled' && (
        <p className="text-[11px] text-[#55645A]">
          {card.resolutionNote || 'Cancelled — no changes were applied.'}
        </p>
      )}

      {card.status === 'stale' && (
        <div className="flex items-start gap-1.5 rounded-lg border border-[#C86432]/35 bg-[#F9EDE6] px-2.5 py-2 text-[11px] text-[#7D3512]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{card.resolutionNote || 'Proposal is stale and could not be applied.'}</span>
        </div>
      )}
    </div>
  );
}

export const AskHaulEPanel: React.FC<AskHaulEPanelProps> = ({
  open,
  messages,
  selectedRecipe,
  isSending,
  errorMsg,
  failedStep,
  onClose,
  onClearSelectedRecipe,
  onSendQuestion,
  onClearHistory,
  onNavigateTarget,
  onConfirmProposal,
  onCancelProposal,
}) => {
  const [inputText, setInputText] = useState('');
  const [proposalFeedback, setProposalFeedback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isSending) return;
    setInputText('');
    setProposalFeedback(null);
    onSendQuestion(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#143022]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Ask Haul-E Assistant"
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#E2DBD0] bg-[#FAF7F2] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E2DBD0] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E4431] text-[#FAF7F2]">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#1A2820]">Ask Haul-E</h2>
              <p className="text-[11px] text-[#55645A]">
                Food safety, substitutions, kitchen stock &amp; guided actions
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setProposalFeedback(null);
                  onClearHistory();
                }}
                aria-label="Clear chat history"
                className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2] hover:text-[#7D3512]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ask Haul-E"
              className="rounded-lg p-2 text-[#55645A] hover:bg-[#F3EDE2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Context & Quick Questions */}
        <div className="border-b border-[#E2DBD0] bg-white/80 px-5 py-3 space-y-2.5">
          {selectedRecipe && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1E4431]/25 bg-[#EAF2EC] px-3 py-1.5 text-xs text-[#143022]">
              <span className="truncate">
                Recipe context: <strong>{selectedRecipe.title}</strong>
              </span>
              <button
                type="button"
                onClick={onClearSelectedRecipe}
                aria-label="Clear recipe context"
                className="rounded p-0.5 hover:bg-[#D5E6D9]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div>
            <p className="text-[11px] font-medium text-[#55645A] mb-1.5">Quick questions</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isSending}
                  onClick={() => {
                    setProposalFeedback(null);
                    onSendQuestion(q);
                  }}
                  className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-2.5 py-1.5 text-left text-[11px] font-medium text-[#1A2820] hover:border-[#1E4431]/50 hover:bg-[#F3EDE2] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-2.5 text-xs text-[#55645A]">
              <div className="flex items-center gap-2 text-[#1E4431] font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Tool-grounded guidance, zero silent edits</span>
              </div>
              <p className="leading-relaxed">
                Ask about safe thawing and storage temperatures, substitutions, missing groceries,
                cooking a planned meal, or updating stock.
              </p>
              <p className="leading-relaxed">
                Any inventory, grocery, cooking, or plan change appears as a Confirm/Cancel card
                and only saves when you press Confirm.
              </p>
            </div>
          ) : (
            messages.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#1E4431] px-4 py-2.5 text-sm text-[#FAF7F2]">
                      {turn.content}
                    </div>
                  </div>
                );
              }

              const originMeta = turn.responseOrigin
                ? ORIGIN_BADGE[turn.responseOrigin]
                : ORIGIN_BADGE.ai_generated;

              return (
                <div key={turn.id} className="space-y-2">
                  <div className="rounded-2xl rounded-tl-sm border border-[#E2DBD0] bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#55645A]">
                      {turn.route && (
                        <span className="font-medium text-[#1A2820]">
                          {ROUTE_LABELS[turn.route]}
                        </span>
                      )}
                      {turn.route && <span aria-hidden="true">·</span>}
                      <span
                        className={`rounded-md border px-2 py-0.5 font-medium ${originMeta.className}`}
                      >
                        {originMeta.label}
                      </span>
                    </div>

                    <MarkdownText content={turn.content} />

                    {turn.proposals && turn.proposals.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {turn.proposals.map((card) => (
                          <ProposalCardView
                            key={card.proposalId}
                            card={card}
                            onConfirm={() => {
                              setProposalFeedback(null);
                              onConfirmProposal(turn.id, card.proposalId);
                            }}
                            onCancel={() => {
                              setProposalFeedback(null);
                              onCancelProposal(turn.id, card.proposalId);
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {turn.agentActivity && turn.agentActivity.length > 0 && (
                      <AgentActivitySection entries={turn.agentActivity} />
                    )}

                    {turn.citations && turn.citations.length > 0 && (
                      <div className="border-t border-[#F3EDE2] pt-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#55645A]">Cited sources</p>
                        <ul className="space-y-1.5">
                          {turn.citations.map((src) => (
                            <li
                              key={src.docId}
                              className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-[11px]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#1E4431] hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{src.title}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                                <span className="font-mono tabular-nums text-[#55645A] shrink-0">
                                  sim {src.similarityScore.toFixed(2)}
                                </span>
                              </div>
                              <p className="text-[#55645A] mt-0.5">
                                {src.publisher} · Accessed {src.accessedAt}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {turn.suggestedActions && turn.suggestedActions.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-t border-[#F3EDE2] pt-2.5">
                        {turn.suggestedActions.map((act) => (
                          <button
                            key={act.target}
                            type="button"
                            onClick={() => {
                              onNavigateTarget(act.target);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#1E4431]/30 bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#1E4431] hover:bg-[#EAF2EC]"
                          >
                            <span>{act.label}</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}

                    {turn.model && (
                      <p className="text-[10px] text-[#55645A] font-mono tabular-nums">
                        {turn.model} · {turn.embeddingModel}
                        {turn.usageMetadata?.totalTokenCount !== undefined
                          ? ` · ${turn.usageMetadata.totalTokenCount} tokens`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isSending && (
            <div className="rounded-xl border border-[#E2DBD0] bg-white px-4 py-3 text-xs text-[#55645A] flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#1E4431] animate-pulse" />
              <span>Running kitchen tools &amp; checking reference corpus...</span>
            </div>
          )}

          {(errorMsg || proposalFeedback) && (
            <div
              role="alert"
              className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] px-4 py-3 text-xs text-[#7D3512] space-y-1"
            >
              {failedStep && (
                <p className="font-semibold">Step failed: {failedStep}</p>
              )}
              <p>{proposalFeedback ?? errorMsg}</p>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#E2DBD0] bg-white px-4 py-3 space-y-2"
        >
          <div className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask about food safety, stock, purchases, or meals..."
              aria-label="Ask Haul-E input"
              className="flex-1 rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#1E4431] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              aria-label="Send question"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E4431] px-4 py-2.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </div>
          <p className="text-[10px] text-[#55645A]">
            Any state changes require clicking Confirm on a proposal card.
          </p>
        </form>
      </div>
    </div>
  );
};
