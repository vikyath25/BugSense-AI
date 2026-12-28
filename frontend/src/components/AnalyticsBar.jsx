import React, { useMemo } from 'react';
import { Bug, CheckCircle2, AlertTriangle } from 'lucide-react';

/**
 * Compact summary metrics and progress bars for project bugs.
 */
const AnalyticsBar = ({ issues = [] }) => {
  const stats = useMemo(() => {
    const total = issues.length;
    let open = 0;
    let active = 0;
    let resolved = 0;
    let critical = 0;
    let high = 0;

    for (const issue of issues) {
      if (issue.status === 'Open') open += 1;
      else if (issue.status === 'In Progress' || issue.status === 'Testing') active += 1;
      else if (issue.status === 'Resolved') resolved += 1;

      if (issue.severity === 'Critical') critical += 1;
      else if (issue.severity === 'High') high += 1;
    }

    const criticalHigh = critical + high;
    const resolvedPct = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const openPct = total > 0 ? Math.round((open / total) * 100) : 0;
    const activePct = total > 0 ? Math.round((active / total) * 100) : 0;
    const highRiskPct = total > 0 ? Math.round((criticalHigh / total) * 100) : 0;

    return {
      total,
      open,
      active,
      resolved,
      critical,
      high,
      criticalHigh,
      resolvedPct,
      openPct,
      activePct,
      highRiskPct,
    };
  }, [issues]);

  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Bugs</p>
            <p className="mt-0.5 text-2xl font-bold text-slate-900">{stats.total}</p>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Bug className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500">
            <span>In Progress / Testing: {stats.active}</span>
            <span className="font-medium text-indigo-600">{stats.activePct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${stats.activePct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Open / Resolved</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-amber-600">{stats.open}</span>
              <span className="text-sm text-slate-400">/</span>
              <span className="text-2xl font-bold text-emerald-600">{stats.resolved}</span>
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500">
            <span>Open {stats.openPct}%</span>
            <span className="font-medium text-emerald-600">Resolved {stats.resolvedPct}%</span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${stats.openPct}%` }}
            />
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${stats.resolvedPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Critical / High</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-rose-600">{stats.criticalHigh}</span>
              <span className="text-xs text-slate-400">
                ({stats.critical}C · {stats.high}H)
              </span>
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <AlertTriangle className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500">
            <span>High-severity share</span>
            <span className="font-medium text-rose-600">{stats.highRiskPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-rose-500 transition-all duration-300"
              style={{ width: `${stats.highRiskPct}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};

export default AnalyticsBar;
