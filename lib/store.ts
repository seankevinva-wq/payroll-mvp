"use client";
import { ClockEntry, AwardRate } from "./types";
import { DEFAULT_AWARD_RATES } from "./mock-data";

export function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for non-secure contexts (HTTP over LAN)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const ENTRIES_KEY = "payroll_clock_entries";
const RATES_KEY = "payroll_award_rates";

// ── Clock entries (localStorage fallback) ────────────────────────────────────
// Used when Supabase is not configured. The primary path is IndexedDB →
// /api/clock, but these functions keep the app working standalone.

export function getEntries(): ClockEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: Omit<ClockEntry, "jobId" | "jobName" | "note" | "syncedToSimpro">[] =
      JSON.parse(localStorage.getItem(ENTRIES_KEY) || "[]");
    // Backfill new fields for entries created before the schema update
    return raw.map((e) => ({
      jobId: null,
      jobName: null,
      note: null,
      syncedToSimpro: false,
      ...e,
    }));
  } catch {
    return [];
  }
}

export function saveEntries(entries: ClockEntry[]) {
  localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
}

export function getActiveEntry(employeeId: string): ClockEntry | null {
  return (
    getEntries().find(
      (e) => e.employeeId === employeeId && e.clockedOutAt === null
    ) ?? null
  );
}

export function clockIn(
  employeeId: string,
  employeeName: string,
  lat: number | null,
  lng: number | null,
  locationLabel: string | null,
  photoDataUrl: string | null
): ClockEntry {
  const entry: ClockEntry = {
    id: generateId(),
    employeeId,
    employeeName,
    clockedInAt: new Date().toISOString(),
    clockedOutAt: null,
    lat,
    lng,
    locationLabel,
    photoDataUrl,
    jobId: null,
    jobName: null,
    note: null,
    syncedToSimpro: false,
  };
  const entries = getEntries();
  entries.unshift(entry);
  saveEntries(entries);
  return entry;
}

export function clockOut(entryId: string): ClockEntry | null {
  const entries = getEntries();
  const idx = entries.findIndex((e) => e.id === entryId);
  if (idx === -1) return null;
  entries[idx].clockedOutAt = new Date().toISOString();
  saveEntries(entries);
  return entries[idx];
}

// ── Award rates ───────────────────────────────────────────────────────────────

export function getAwardRates(): AwardRate[] {
  if (typeof window === "undefined") return DEFAULT_AWARD_RATES;
  try {
    const stored = localStorage.getItem(RATES_KEY);
    return stored ? JSON.parse(stored) : DEFAULT_AWARD_RATES;
  } catch {
    return DEFAULT_AWARD_RATES;
  }
}

export function saveAwardRates(rates: AwardRate[]) {
  localStorage.setItem(RATES_KEY, JSON.stringify(rates));
}

// ── Utils ─────────────────────────────────────────────────────────────────────

export function formatDuration(start: string, end: string | null): string {
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const mins = Math.floor((e - s) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-AU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
