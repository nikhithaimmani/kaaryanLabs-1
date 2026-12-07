import React, { useState } from 'react';
import { Bot, Database, Send, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

const PRESET_QUERIES = [
  'How many buses are currently active?',
  'Which routes have available seats?',
  'Which vehicles need maintenance this month?',
  'What was the fuel expenditure and are there any anomalies?',
  'Which driver licences or vehicle documents are expiring soon?',
  'Summarize pending transport applications and outstanding fees.',
];

export function AiAssistantDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    model: string;
    generatedAt: string;
    authorizedScope: string;
    verifiedFacts: Record<string, any>;
    aiAnalysis: string;
  } | null>(null);
  const [showRawFacts, setShowRawFacts] = useState(false);

  if (!open) return null;

  const submitQuery = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ query: trimmed }),
      });
      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Unable to reach Gemini AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Transport AI Operations Analyst</h2>
              <p className="text-xs text-slate-500">Grounded in authorized SQLite ERP records</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">Suggested Operational Queries</div>
            <div className="flex flex-wrap gap-2">
              {PRESET_QUERIES.map((pq) => (
                <button
                  key={pq}
                  type="button"
                  onClick={() => submitQuery(pq)}
                  disabled={loading}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                >
                  {pq}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>
          )}

          {loading && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Querying authorized database records and synthesizing transport insights...
            </div>
          )}

          {result && !loading && (
            <div className="space-y-4">
              {/* AI Analysis block */}
              <div className="rounded-lg border border-blue-200 bg-blue-50/30 p-4">
                <div className="flex items-center justify-between border-b border-blue-100 pb-2 text-xs text-blue-900">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Bot className="h-3.5 w-3.5" />
                    AI-Generated Analysis (Verify against source records)
                  </span>
                  <span className="font-mono text-[11px] text-blue-700">{result.model}</span>
                </div>
                <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {result.aiAnalysis}
                </div>
              </div>

              {/* Verified Database Facts block */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Database className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Verified Database Facts · {result.authorizedScope}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRawFacts((v) => !v)}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    {showRawFacts ? 'Hide JSON' : 'Inspect Source JSON'}
                  </button>
                </div>
                {showRawFacts && (
                  <pre className="mt-3 max-h-64 overflow-auto rounded bg-white p-3 font-mono text-[11px] text-slate-700 border border-slate-200">
                    {JSON.stringify(result.verifiedFacts, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(query);
          }}
          className="border-t border-slate-200 p-4 bg-slate-50"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about fleet utilization, routes, fuel anomalies, fees..."
              className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              Analyze
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
