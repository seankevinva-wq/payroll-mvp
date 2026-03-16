"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { EMPLOYEES, DEFAULT_AWARD_RATES } from "@/lib/mock-data";
import {
  getEntries,
  getAwardRates,
  saveAwardRates,
  formatTime,
  formatDuration,
} from "@/lib/store";
import type { ClockEntry, AwardRate } from "@/lib/types";

type Tab = "live" | "history" | "simpro" | "rates";

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("live");
  const [entries, setEntries] = useState<ClockEntry[]>([]);
  const [rates, setRates] = useState<AwardRate[]>(DEFAULT_AWARD_RATES);
  const [loading, setLoading] = useState(true);
  const [backendAvailable, setBackendAvailable] = useState(false);

  const loadEntries = useCallback(async () => {
    try {
      const res = await fetch("/api/clock?limit=200");
      if (res.ok) {
        const data = await res.json();
        if (data.configured && data.entries) {
          setEntries(data.entries);
          setBackendAvailable(true);
          return;
        }
      }
    } catch {
      // Network error or Supabase not configured
    }
    // Fallback: localStorage
    setBackendAvailable(false);
    setEntries(
      getEntries().map((e) => ({
        ...e,
        jobId: null,
        jobName: null,
        note: null,
        syncedToSimpro: false,
      }))
    );
  }, []);

  useEffect(() => {
    setRates(getAwardRates());
    loadEntries().finally(() => setLoading(false));
  }, [loadEntries]);

  // Auto-refresh every 15s
  useEffect(() => {
    const id = setInterval(() => loadEntries(), 15000);
    return () => clearInterval(id);
  }, [loadEntries]);

  function updateRate(role: string, field: keyof AwardRate, value: string) {
    const updated = rates.map((r) =>
      r.role === role ? { ...r, [field]: parseFloat(value) || 0 } : r
    );
    setRates(updated);
    saveAwardRates(updated);
  }

  const activeEntries = entries.filter((e) => !e.clockedOutAt);
  const completedEntries = entries.filter((e) => !!e.clockedOutAt);
  const activeIds = new Set(activeEntries.map((e) => e.employeeId));

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
        <div>
          <h1 className="text-lg font-bold">Admin Dashboard</h1>
          <p className="text-xs text-slate-400">
            {activeEntries.length} on site · {EMPLOYEES.length - activeEntries.length} away
            {backendAvailable ? (
              <span className="ml-2 text-green-500">● Live</span>
            ) : (
              <span className="ml-2 text-amber-500">● Local</span>
            )}
          </p>
        </div>
        <Link href="/" className="text-sm text-slate-400 hover:text-white">
          ← Home
        </Link>
      </header>

      <nav className="flex border-b border-slate-800">
        {(["live", "history", "simpro", "rates"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-5 py-3 text-sm font-medium capitalize transition ${
              tab === t
                ? "border-b-2 border-blue-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {t === "live"
              ? "Live"
              : t === "simpro"
              ? "Simpro"
              : t === "rates"
              ? "Award Rates"
              : "History"}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-6 overflow-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-500 text-sm">
            Loading…
          </div>
        ) : (
          <>
            {tab === "live" && (
              <LiveTab
                employees={EMPLOYEES}
                activeEntries={activeEntries}
                activeIds={activeIds}
              />
            )}
            {tab === "history" && <HistoryTab entries={entries} />}
            {tab === "simpro" && (
              <SimproTab
                entries={completedEntries}
                backendAvailable={backendAvailable}
              />
            )}
            {tab === "rates" && (
              <RatesTab rates={rates} onUpdate={updateRate} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

// ── Live Tab ──────────────────────────────────────────────────────────────────

function LiveTab({
  employees,
  activeEntries,
  activeIds,
}: {
  employees: typeof EMPLOYEES;
  activeEntries: ClockEntry[];
  activeIds: Set<string>;
}) {
  return (
    <div>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Currently On Site ({activeEntries.length})
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-8">
        {activeEntries.map((entry) => (
          <div
            key={entry.id}
            className="rounded-xl bg-green-900/30 border border-green-700/40 p-4 flex gap-3"
          >
            {entry.photoDataUrl ? (
              <img
                src={entry.photoDataUrl}
                alt={entry.employeeName}
                className="h-12 w-12 rounded-full object-cover flex-shrink-0 border border-green-600"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-slate-700 flex items-center justify-center text-lg flex-shrink-0">
                👷
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold truncate">{entry.employeeName}</div>
              <div className="text-xs text-green-400 mt-0.5">
                Since {formatTime(entry.clockedInAt)} ·{" "}
                {formatDuration(entry.clockedInAt, null)}
              </div>
              {entry.jobName && (
                <div className="text-xs text-blue-400 mt-0.5 truncate">
                  {entry.jobName}
                </div>
              )}
              {entry.locationLabel && (
                <div className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                  {entry.locationLabel}
                </div>
              )}
            </div>
          </div>
        ))}
        {activeEntries.length === 0 && (
          <p className="text-slate-500 col-span-full text-sm">
            No one clocked in yet today.
          </p>
        )}
      </div>

      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Off Site ({employees.length - activeEntries.length})
      </h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {employees
          .filter((e) => !activeIds.has(e.id))
          .map((emp) => (
            <div
              key={emp.id}
              className="rounded-xl bg-slate-800/60 border border-slate-700/40 p-4 flex items-center gap-3"
            >
              <div className="h-10 w-10 rounded-full bg-slate-700 flex items-center justify-center text-base flex-shrink-0">
                👤
              </div>
              <div>
                <div className="font-medium text-sm text-slate-300">
                  {emp.name}
                </div>
                <div className="text-xs text-slate-500 capitalize mt-0.5">
                  {emp.role.replace(/_/g, " ")}
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

// ── History Tab ───────────────────────────────────────────────────────────────

function HistoryTab({ entries }: { entries: ClockEntry[] }) {
  const sorted = [...entries].sort(
    (a, b) =>
      new Date(b.clockedInAt).getTime() - new Date(a.clockedInAt).getTime()
  );

  return (
    <div>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
        All Entries ({entries.length})
      </h2>
      {sorted.length === 0 ? (
        <p className="text-slate-500 text-sm">
          No entries yet. Workers need to clock in first.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-left text-xs text-slate-400 uppercase tracking-wider">
                <th className="pb-3 pr-4">Employee</th>
                <th className="pb-3 pr-4">Date</th>
                <th className="pb-3 pr-4">In</th>
                <th className="pb-3 pr-4">Out</th>
                <th className="pb-3 pr-4">Duration</th>
                <th className="pb-3 pr-4">Job</th>
                <th className="pb-3 pr-4">Note</th>
                <th className="pb-3">Photo</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((entry) => (
                <tr
                  key={entry.id}
                  className={`border-b border-slate-800/50 ${
                    entry.note ? "bg-amber-950/20" : ""
                  }`}
                >
                  <td className="py-3 pr-4 font-medium">{entry.employeeName}</td>
                  <td className="py-3 pr-4 text-slate-400">
                    {new Date(entry.clockedInAt).toLocaleDateString("en-AU", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </td>
                  <td className="py-3 pr-4 tabular-nums">
                    {formatTime(entry.clockedInAt)}
                  </td>
                  <td className="py-3 pr-4 tabular-nums">
                    {entry.clockedOutAt ? (
                      formatTime(entry.clockedOutAt)
                    ) : (
                      <span className="text-green-400 font-medium">Active</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 tabular-nums text-slate-300">
                    {formatDuration(entry.clockedInAt, entry.clockedOutAt)}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-400 max-w-[120px] truncate">
                    {entry.jobName ?? "—"}
                  </td>
                  <td className="py-3 pr-4 max-w-[140px]">
                    {entry.note ? (
                      <span
                        className="text-xs text-amber-300 italic truncate block"
                        title={entry.note}
                      >
                        ⚑ {entry.note}
                      </span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="py-3">
                    {entry.photoDataUrl ? (
                      <img
                        src={entry.photoDataUrl}
                        alt=""
                        className="h-8 w-8 rounded-full object-cover border border-slate-600 cursor-pointer"
                        onClick={() =>
                          window.open(entry.photoDataUrl!, "_blank")
                        }
                      />
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Simpro Tab ────────────────────────────────────────────────────────────────

function SimproTab({
  entries,
  backendAvailable,
}: {
  entries: ClockEntry[];
  backendAvailable: boolean;
}) {
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryResults, setRetryResults] = useState<Record<string, boolean>>({});

  async function retrySync(entry: ClockEntry) {
    if (!entry.clockedOutAt || !entry.jobId) return;
    setRetrying(entry.id);
    try {
      const res = await fetch("/api/simpro/timesheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: entry.employeeId,
          jobId: entry.jobId,
          startTime: entry.clockedInAt,
          endTime: entry.clockedOutAt,
          entryId: entry.id,
          note: entry.note,
        }),
      });
      setRetryResults((r) => ({ ...r, [entry.id]: res.ok }));
    } catch {
      setRetryResults((r) => ({ ...r, [entry.id]: false }));
    } finally {
      setRetrying(null);
    }
  }

  const completedWithJob = entries.filter(
    (e) => e.clockedOutAt && e.jobId
  );
  const completedNoJob = entries.filter(
    (e) => e.clockedOutAt && !e.jobId
  );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Simpro Sync Status
        </h2>
        {!backendAvailable && (
          <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs text-amber-400 font-medium">
            Connect Supabase for live sync
          </span>
        )}
      </div>

      {completedWithJob.length === 0 ? (
        <p className="text-slate-500 text-sm">
          No completed entries with jobs yet.
        </p>
      ) : (
        <div className="overflow-x-auto mb-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-left text-xs text-slate-400 uppercase tracking-wider">
                <th className="pb-3 pr-4">Employee</th>
                <th className="pb-3 pr-4">Date</th>
                <th className="pb-3 pr-4">Job</th>
                <th className="pb-3 pr-4 text-right">Hours</th>
                <th className="pb-3 text-right">Simpro</th>
              </tr>
            </thead>
            <tbody>
              {completedWithJob.map((entry) => {
                const hours =
                  (new Date(entry.clockedOutAt!).getTime() -
                    new Date(entry.clockedInAt).getTime()) /
                  3600000;
                const synced =
                  retryResults[entry.id] ?? entry.syncedToSimpro;

                return (
                  <tr key={entry.id} className="border-b border-slate-800/50">
                    <td className="py-3 pr-4 font-medium">
                      {entry.employeeName}
                      {entry.note && (
                        <span
                          className="ml-1.5 text-amber-400 cursor-help"
                          title={`Early clock-out note: ${entry.note}`}
                        >
                          ⚑
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-400">
                      {new Date(entry.clockedInAt).toLocaleDateString("en-AU", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </td>
                    <td className="py-3 pr-4 text-slate-300 text-xs max-w-[160px] truncate">
                      {entry.jobName}
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums">
                      {hours.toFixed(1)}h
                    </td>
                    <td className="py-3 text-right">
                      {synced ? (
                        <span className="rounded-full bg-green-500/20 px-2 py-0.5 text-xs text-green-400 font-medium">
                          ✓ Synced
                        </span>
                      ) : (
                        <button
                          onClick={() => retrySync(entry)}
                          disabled={retrying === entry.id || !backendAvailable}
                          className="rounded-full bg-red-500/20 px-2 py-0.5 text-xs text-red-400 font-medium hover:bg-red-500/40 disabled:opacity-50"
                        >
                          {retrying === entry.id ? "Syncing…" : "⟳ Retry"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {completedNoJob.length > 0 && (
        <>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Completed without job selected ({completedNoJob.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-left text-xs text-slate-400 uppercase tracking-wider">
                  <th className="pb-3 pr-4">Employee</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3">Hours</th>
                </tr>
              </thead>
              <tbody>
                {completedNoJob.map((entry) => {
                  const hours =
                    (new Date(entry.clockedOutAt!).getTime() -
                      new Date(entry.clockedInAt).getTime()) /
                    3600000;
                  return (
                    <tr key={entry.id} className="border-b border-slate-800/50">
                      <td className="py-3 pr-4 font-medium">
                        {entry.employeeName}
                      </td>
                      <td className="py-3 pr-4 text-slate-400">
                        {new Date(entry.clockedInAt).toLocaleDateString(
                          "en-AU",
                          { weekday: "short", day: "numeric", month: "short" }
                        )}
                      </td>
                      <td className="py-3 tabular-nums">{hours.toFixed(1)}h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="mt-4 text-xs text-slate-500">
        ⚑ flags entries with early clock-out notes for HR review. Retry syncs
        failed entries to Simpro work orders.
      </p>
    </div>
  );
}

// ── Award Rates Tab ───────────────────────────────────────────────────────────

function RatesTab({
  rates,
  onUpdate,
}: {
  rates: AwardRate[];
  onUpdate: (role: string, field: keyof AwardRate, value: string) => void;
}) {
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Award Rates (MA0002)
        </h2>
        <span className="text-xs text-slate-500">
          Update every 6 months when government releases new rates
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-left text-xs text-slate-400 uppercase tracking-wider">
              <th className="pb-3 pr-4">Role</th>
              <th className="pb-3 pr-4 text-right">Normal $/hr</th>
              <th className="pb-3 pr-4 text-right">1.5× $/hr</th>
              <th className="pb-3 text-right">2× $/hr</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((rate) => (
              <tr key={rate.role} className="border-b border-slate-800/50">
                <td className="py-3 pr-4 font-medium">{rate.label}</td>
                {(["normalRate", "rate1_5x", "rate2x"] as const).map((field) => (
                  <td key={field} className="py-3 pr-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <span className="text-slate-500">$</span>
                      <input
                        type="number"
                        step="0.01"
                        defaultValue={rate[field] as number}
                        onBlur={(e) =>
                          onUpdate(rate.role, field, e.target.value)
                        }
                        className="w-20 rounded-lg bg-slate-800 px-2 py-1 text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Changes save automatically to local storage. Normal day is 7.6 hrs,
        next 2 hrs at 1.5×, then 2×.
      </p>
    </div>
  );
}
