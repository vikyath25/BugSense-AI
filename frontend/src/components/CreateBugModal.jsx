import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  AlertTriangle,
  Loader2,
  Bug,
  CheckCircle2,
  ListChecks,
} from 'lucide-react';
import api from '../api';

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

const INITIAL_FORM = {
  title: '',
  rawError: '',
  description: '',
  severity: 'Medium',
  possibleCause: '',
  debuggingSteps: [],
  tags: [],
};

const CreateBugModal = ({ isOpen, onClose, projectId, onIssueCreated }) => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [stepsText, setStepsText] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const lastCheckedTextRef = useRef('');

  useEffect(() => {
    if (!isOpen) {
      setForm(INITIAL_FORM);
      setStepsText('');
      setDuplicateWarning(null);
      setErrorMsg('');
      lastCheckedTextRef.current = '';
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const runDuplicateCheck = async (titleValue, rawErrorValue) => {
    if (!projectId) return;

    const combinedText = [titleValue, rawErrorValue]
      .map((item) => (item || '').trim())
      .filter(Boolean)
      .join('\n');

    if (combinedText.length < 5 || combinedText === lastCheckedTextRef.current) {
      if (!combinedText) {
        setDuplicateWarning(null);
        lastCheckedTextRef.current = '';
      }
      return;
    }

    lastCheckedTextRef.current = combinedText;
    setCheckingDuplicate(true);

    try {
      const { data } = await api.post('/issues/check-duplicate', {
        projectId,
        text: combinedText,
      });

      if (data?.isDuplicate && data.matchedIssue) {
        setDuplicateWarning({
          matchedIssue: data.matchedIssue,
          similarityPercent: Math.round((data.score || 0) * 100),
        });
      } else {
        setDuplicateWarning(null);
      }
    } catch (err) {
      // Non-blocking check: log error without preventing user from filing bug
      console.error('Duplicate check failed:', err);
    } finally {
      setCheckingDuplicate(false);
    }
  };

  const handleFieldBlur = () => {
    runDuplicateCheck(form.title, form.rawError);
  };

  const handleAiTriage = async () => {
    if (!form.rawError.trim()) {
      setErrorMsg('Paste a raw error or stack trace first to run AI Auto-Triage.');
      return;
    }

    setErrorMsg('');
    setTriaging(true);

    try {
      const { data } = await api.post('/issues/triage', {
        rawError: form.rawError,
      });

      const nextSteps = Array.isArray(data.debuggingSteps) ? data.debuggingSteps : [];
      const nextTags = Array.isArray(data.tags) ? data.tags : [];
      const nextTitle = data.title || form.title;

      setForm((prev) => ({
        ...prev,
        title: nextTitle,
        description: data.description || prev.description,
        severity: SEVERITIES.includes(data.severity) ? data.severity : prev.severity,
        possibleCause: data.possibleCause || prev.possibleCause,
        debuggingSteps: nextSteps,
        tags: nextTags,
      }));
      setStepsText(nextSteps.join('\n'));

      // Re-run duplicate check with AI-enriched title + rawError
      await runDuplicateCheck(nextTitle, form.rawError);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to run AI Auto-Triage.');
    } finally {
      setTriaging(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!projectId) {
      setErrorMsg('Please select or create a project first.');
      return;
    }

    if (!form.title.trim()) {
      setErrorMsg('Bug title is required.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    const parsedSteps = stepsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    try {
      const { data } = await api.post('/issues', {
        projectId,
        title: form.title.trim(),
        description: form.description.trim(),
        rawError: form.rawError.trim(),
        severity: form.severity,
        possibleCause: form.possibleCause.trim(),
        debuggingSteps: parsedSteps.length > 0 ? parsedSteps : form.debuggingSteps,
        tags: form.tags,
        source: 'Manual',
      });

      if (onIssueCreated && data?.issue) {
        onIssueCreated(data.issue);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to create bug report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Bug className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Report New Bug</h2>
              <p className="text-xs text-slate-500">
                Automatic semantic deduplication & local LLM triage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Semantic Duplicate Warning Banner */}
          {duplicateWarning && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="text-sm">
                <p className="font-semibold">
                  Possible duplicate detected ({duplicateWarning.similarityPercent}% match)
                </p>
                <p className="mt-0.5 text-amber-800">
                  Existing bug:{' '}
                  <span className="font-medium underline decoration-amber-400">
                    {duplicateWarning.matchedIssue.title}
                  </span>{' '}
                  <span className="ml-1 inline-block rounded bg-amber-200/80 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                    {duplicateWarning.matchedIssue.status}
                  </span>
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Raw Error / Stack Trace + AI Auto-Triage Button */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">
                Raw Error / Stack Trace
              </label>
              <button
                type="button"
                onClick={handleAiTriage}
                disabled={triaging || !form.rawError.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {triaging ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Triaging...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Auto-Triage
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={4}
              value={form.rawError}
              onChange={(e) => setForm((prev) => ({ ...prev, rawError: e.target.value }))}
              onBlur={handleFieldBlur}
              placeholder="Paste stack trace, exception message, or console error here..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {/* Title & Severity */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700">
                  Title <span className="text-rose-500">*</span>
                </label>
                {checkingDuplicate && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Checking duplicates...
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                onBlur={handleFieldBlur}
                placeholder="e.g. TypeError when reading user.profile on /checkout"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Severity
              </label>
              <select
                value={form.severity}
                onChange={(e) => setForm((prev) => ({ ...prev, severity: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Steps to reproduce, expected vs actual behavior..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {/* AI-Populated Possible Cause & Debugging Steps */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <CheckCircle2 className="h-3.5 w-3.5 text-indigo-500" />
                Possible Cause
              </label>
              <textarea
                rows={3}
                value={form.possibleCause}
                onChange={(e) => setForm((prev) => ({ ...prev, possibleCause: e.target.value }))}
                placeholder="Auto-filled by AI Auto-Triage or enter manually..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <ListChecks className="h-3.5 w-3.5 text-indigo-500" />
                Debugging Steps (one per line)
              </label>
              <textarea
                rows={3}
                value={stepsText}
                onChange={(e) => setStepsText(e.target.value)}
                placeholder="1. Inspect stack trace line..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {form.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">AI Tags:</span>
              {form.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                'Create Bug Ticket'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateBugModal;
