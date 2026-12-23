import {NUTRITION_SOURCE, NUTRITION_FOODS, USDA_NUTRITION_SOURCE} from '../domain/nutrition';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Download, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { fetchJsonApi } from '../domain/apiClient';
import { exportStateToJson } from '../domain/storage';
import type { HaulEState } from '../domain/types';
import { getRecipeKnowledgeBaseStatus } from '../knowledge-base';

interface PrivacySettingsViewProps {
  state: HaulEState;
  onImportJson: (jsonText: string) => { ok: boolean; error?: string };
  onDeleteAllLocalData: () => { ok: boolean; error?: string };
}

interface CorpusApiSummary {
  totalDocuments: number;
  embeddingModel: string;
  counts: {
    A_RECIPE: number;
    B_FOOD_SAFETY: number;
    C_SUBSTITUTION: number;
    D_CUISINE_TECHNIQUE: number;
  };
}

export const PrivacySettingsView: React.FC<PrivacySettingsViewProps> = ({
  state,
  onImportJson,
  onDeleteAllLocalData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importText, setImportText] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [corpusSummary, setCorpusSummary] = useState<CorpusApiSummary | null>(null);

  useEffect(() => {
    let active = true;
    if (typeof fetch !== 'function') return undefined;
    fetchJsonApi<CorpusApiSummary>('/api/kb/corpus')
      .then((data) => {
        if (active && data && typeof data.totalDocuments === 'number') {
          setCorpusSummary(data);
        }
      })
      .catch(() => {
        // Ignore in offline/unit-test environments
      });
    return () => {
      active = false;
    };
  }, []);

  const kbStatus = useMemo(
    () => getRecipeKnowledgeBaseStatus(state.customIngredients),
    [state.customIngredients],
  );

  const handleExport = () => {
    setFeedback(null);
    try {
      const json = exportStateToJson(state);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `haul-e-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback({ kind: 'ok', text: `Exported backup JSON (${json.length.toLocaleString()} bytes).` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Export failed.',
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error ?? 'Could not import this backup file.' });
      } else {
        setFeedback({ kind: 'ok', text: `Imported "${file.name}" successfully.` });
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.onerror = () => {
      setFeedback({ kind: 'error', text: 'Could not read the selected file.' });
    };
    reader.readAsText(file);
  };

  const handlePasteImport = () => {
    setFeedback(null);
    if (!importText.trim()) {
      setFeedback({ kind: 'error', text: 'Paste exported JSON before importing.' });
      return;
    }
    const res = onImportJson(importText);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error ?? 'Could not import this backup text.' });
      return;
    }
    setImportText('');
    setFeedback({ kind: 'ok', text: 'Backup imported successfully.' });
  };

  const handleConfirmDeleteAll = () => {
    setFeedback(null);
    const res = onDeleteAllLocalData();
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error ?? 'Could not clear local browser storage.' });
      return;
    }
    setConfirmDeleteOpen(false);
    setFeedback({
      kind: 'ok',
      text: 'All local browser data was deleted and the app was reset.',
    });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-[#E2DBD0] pb-5">
        <h2 className="font-display text-2xl font-semibold text-[#1A2820]">
          Privacy &amp; Settings
        </h2>
        <p className="mt-1 text-sm text-[#55645A]">
          Manage local demonstration storage, export/import backups, or reset all records.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.kind === 'error'
              ? 'border-[#C86432]/40 bg-[#F9EDE6] text-[#7D3512]'
              : 'border-[#1E4431]/30 bg-[#EAF2EC] text-[#143022]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Single clear storage disclosure */}
      <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-2.5">
        <div className="flex items-center gap-2 text-[#1E4431]">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <h3 className="font-display text-base font-semibold text-[#1A2820]">
            Local Browser Storage Notice
          </h3>
        </div>
        <p className="text-sm text-[#55645A] leading-relaxed">
          Your preferences, meal plan, and kitchen stock stay in local browser storage on this
          device. It is not encrypted cloud storage or multi-user account sync, and no API keys are
          stored in your browser. AI requests send your question, recent chat, selected recipe/date context and an application-state
          snapshot to the Haul-E server. Gemini receives selected context and tool results; personal inventory is never written into the shared
          reference corpus.
        </p>
      </section>

      {/* Recipe source separation status (diagnostics / settings) */}
      <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#1E4431]">
          <BookOpen className="h-5 w-5 shrink-0" />
          <h3 className="font-display text-base font-semibold text-[#1A2820]">
            Recipe Sources &amp; Reference Corpus
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3.5">
            <div className="font-semibold text-[#1A2820]">Sample demonstration catalogue</div>
            <div className="mt-1 text-[#55645A]">
              {kbStatus.sampleCatalogueCount} sample recipes active for local sample week demos (not
              source-verified).
            </div>
          </div>
          <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3.5">
            <div className="font-semibold text-[#1A2820]">Source-checked recipe library</div>
            <div className="mt-1 text-[#55645A]">
              {kbStatus.verifiedKnowledgeBaseCount} source-checked recipe records ·{' '}
              {kbStatus.validation.valid
                ? 'Validation checks passing'
                : `${kbStatus.validation.issues.length} validation issue(s)`}
            </div>
          </div>
        </div>
        {corpusSummary && (
          <div className="rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3.5 text-xs space-y-1.5">
            <div className="font-semibold text-[#1A2820]">
              Server Vector RAG Corpus ({corpusSummary.totalDocuments} reference entries ·{' '}
              {corpusSummary.embeddingModel})
            </div>
            <p className="text-[#55645A] tabular-nums">
              Recipes: {corpusSummary.counts.A_RECIPE} · Food safety &amp; thawing:{' '}
              {corpusSummary.counts.B_FOOD_SAFETY} · Substitutions:{' '}
              {corpusSummary.counts.C_SUBSTITUTION} · Cuisine &amp; technique:{' '}
              {corpusSummary.counts.D_CUISINE_TECHNIQUE}
            </p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-2 text-xs"><h3 className="font-semibold text-base">Nutrition data &amp; privacy</h3><p>{Object.keys(NUTRITION_FOODS).length} ingredient mappings from <a className="underline" href={NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">MEXT food-composition tables, Supplement 2023</a>. Mustard oil uses <a className="underline" href={USDA_NUTRITION_SOURCE.url} target="_blank" rel="noreferrer">USDA SR Legacy</a>. Source food codes and app assumptions are shown in Nutrition. This table is separate from the 20-entry RAG reference corpus.</p><p>Browsing the Nutrition dashboard calculates estimates locally, without AI requests. If you ask the chatbot about plan nutrition, it can send calculated estimates and relevant plan context to Gemini. Opening an external source link visits that publisher’s website.</p></section>

      {/* Export / Import */}
      <section className="rounded-2xl border border-[#E2DBD0] bg-white p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-[#1A2820]">
            Export &amp; Import Backup
          </h3>
          <p className="text-xs text-[#55645A] mt-0.5">
            Backup files are checked before replacing your current records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] px-4 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]">
            <Upload className="h-3.5 w-3.5" />
            Import from JSON File
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        <div className="space-y-2 border-t border-[#F3EDE2] pt-4">
          <label className="block">
            <span className="block text-xs font-medium text-[#1A2820] mb-1.5">
              Or paste JSON backup text
            </span>
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"schemaVersion": 1, ...}'
              className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF7F2] p-3 font-mono text-xs focus:border-[#1E4431] focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={handlePasteImport}
            className="rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2]"
          >
            Validate &amp; Import Pasted JSON
          </button>
        </div>
      </section>

      {/* Delete All Local Data */}
      <section className="rounded-2xl border border-[#C86432]/35 bg-white p-5 sm:p-6 space-y-3">
        <h3 className="font-display text-base font-semibold text-[#7D3512]">
          Delete All Local Data
        </h3>
        <p className="text-xs text-[#55645A]">
          Permanently clears preferences, weekly plan, inventory lots, transactions, leftovers, and
          alerts from this browser.
        </p>

        {!confirmDeleteOpen ? (
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C86432] bg-[#F9EDE6] px-4 py-2 text-xs font-semibold text-[#7D3512] hover:bg-[#F2DFD3]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete All Local Data
          </button>
        ) : (
          <div className="rounded-xl border border-[#C86432]/40 bg-[#F9EDE6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#7D3512]">
              Confirm permanent deletion of all Haul-E data in this browser?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-lg border border-[#E2DBD0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A2820]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAll}
                className="rounded-lg bg-[#C86432] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#AD5124]"
              >
                Yes, Delete Everything
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
