"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import { EMPLOYEES } from "@/lib/mock-data";
import { formatDuration, formatTime, clockIn as lsClockIn, clockOut as lsClockOut, getActiveEntry as lsGetActiveEntry } from "@/lib/store";
import type { Employee, ClockEntry, SimproJob } from "@/lib/types";
import {
  queueEntry,
  updateQueuedEntry,
  getQueuedEntry,
  flushQueue,
  registerBackgroundSync,
} from "@/lib/offline-queue";

// Expected shift duration in hours (7.6h = standard Australian day rate)
const EXPECTED_SHIFT_HOURS = 7.6;
// Show early-out note if clocking out more than this many hours before expected finish
const EARLY_THRESHOLD_HOURS = 1;

type Step = "pick" | "job" | "camera" | "active" | "early-note" | "done";

export default function WorkerPage() {
  const [step, setStep] = useState<Step>("pick");
  const [selected, setSelected] = useState<Employee | null>(null);
  const [activeEntry, setActiveEntry] = useState<ClockEntry | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [location, setLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const [cameraError, setCameraError] = useState(false);

  // Job selection
  const [jobs, setJobs] = useState<SimproJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [selectedJob, setSelectedJob] = useState<SimproJob | null>(null);
  const [jobSearch, setJobSearch] = useState("");

  // Early clock-out
  const [earlyNote, setEarlyNote] = useState("");

  // Network status
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // ── Initialisation ──────────────────────────────────────────────────────────

  useEffect(() => {
    // Register service worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .catch((err) => console.warn("SW registration failed:", err));
    }

    // Online / offline listeners
    const setOnline = () => setIsOnline(true);
    const setOffline = () => setIsOnline(false);
    setIsOnline(navigator.onLine);
    window.addEventListener("online", setOnline);
    window.addEventListener("offline", setOffline);

    // iOS fallback: flush on tab focus
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        setSyncing(true);
        flushQueue().finally(() => setSyncing(false));
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("online", setOnline);
      window.removeEventListener("offline", setOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Flush queue when coming back online
  useEffect(() => {
    if (isOnline) {
      setSyncing(true);
      flushQueue().finally(() => setSyncing(false));
    }
  }, [isOnline]);

  // Tick every 30s to update elapsed time display
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // ── Employee selection ──────────────────────────────────────────────────────

  async function pickEmployee(emp: Employee) {
    setSelected(emp);

    // Check IndexedDB first, then localStorage fallback
    const queuedEntry = await (async () => {
      try {
        const all = await import("@/lib/offline-queue").then((m) =>
          m.getQueuedEntries()
        );
        return (
          all.find((e) => e.employeeId === emp.id && !e.clockedOutAt) ?? null
        );
      } catch {
        return null;
      }
    })();

    const existing = queuedEntry ?? lsGetActiveEntry(emp.id);
    if (existing) {
      setActiveEntry(existing);
      setStep("active");
    } else {
      // Fetch jobs before showing camera
      setStep("job");
      fetchJobs();
    }
  }

  // ── Job fetching ────────────────────────────────────────────────────────────

  async function fetchJobs() {
    setJobsLoading(true);
    try {
      const res = await fetch("/api/simpro/jobs");
      if (res.ok) {
        const data = await res.json();
        setJobs(data.jobs ?? []);
      }
    } catch {
      // Offline — jobs list stays empty; user can proceed without job selection
    } finally {
      setJobsLoading(false);
    }
  }

  function pickJob(job: SimproJob) {
    setSelectedJob(job);
    setStep("camera");
    startCamera();
  }

  function skipJobSelection() {
    setSelectedJob(null);
    setStep("camera");
    startCamera();
  }

  // ── Camera ──────────────────────────────────────────────────────────────────

  async function startCamera() {
    setCameraError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(true);
    }
  }

  function capturePhoto(): string | null {
    if (!videoRef.current) return null;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 320;
    canvas.height = videoRef.current.videoHeight || 240;
    canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.7);
  }

  // ── Geolocation ─────────────────────────────────────────────────────────────

  async function getLocation(): Promise<{
    lat: number;
    lng: number;
    label: string;
  } | null> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          }),
        () => resolve(null),
        { timeout: 8000 }
      );
    });
  }

  // ── Clock in ────────────────────────────────────────────────────────────────

  async function handleClockIn() {
    const photoData = capturePhoto();
    const loc = await getLocation();
    stopCamera();
    if (!selected) return;

    const entry: ClockEntry = {
      id: crypto.randomUUID(),
      employeeId: selected.id,
      employeeName: selected.name,
      clockedInAt: new Date().toISOString(),
      clockedOutAt: null,
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      locationLabel: loc?.label ?? null,
      photoDataUrl: photoData,
      jobId: selectedJob?.simproJobId ?? null,
      jobName: selectedJob?.name ?? null,
      note: null,
      syncedToSimpro: false,
      pendingSync: true,
    };

    // Write to IndexedDB (offline-safe)
    await queueEntry(entry);

    // Fallback: also write to localStorage so admin page works without Supabase
    lsClockIn(
      selected.id,
      selected.name,
      entry.lat,
      entry.lng,
      entry.locationLabel,
      photoData
    );

    // Try immediate sync
    if (isOnline) {
      try {
        const res = await fetch("/api/clock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry),
        });
        if (res.ok) {
          await updateQueuedEntry(entry.id, { pendingSync: false });
        }
      } catch {
        // Will sync via Background Sync / visibility flush
        await registerBackgroundSync();
      }
    }

    setActiveEntry(entry);
    setPhoto(photoData);
    setLocation(loc);
    setStep("active");
  }

  async function handleClockInWithoutPhoto() {
    const loc = await getLocation();
    if (!selected) return;

    const entry: ClockEntry = {
      id: crypto.randomUUID(),
      employeeId: selected.id,
      employeeName: selected.name,
      clockedInAt: new Date().toISOString(),
      clockedOutAt: null,
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      locationLabel: loc?.label ?? null,
      photoDataUrl: null,
      jobId: selectedJob?.simproJobId ?? null,
      jobName: selectedJob?.name ?? null,
      note: null,
      syncedToSimpro: false,
      pendingSync: true,
    };

    await queueEntry(entry);
    lsClockIn(
      selected.id,
      selected.name,
      entry.lat,
      entry.lng,
      entry.locationLabel,
      null
    );

    if (isOnline) {
      try {
        const res = await fetch("/api/clock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry),
        });
        if (res.ok) {
          await updateQueuedEntry(entry.id, { pendingSync: false });
        }
      } catch {
        await registerBackgroundSync();
      }
    }

    setActiveEntry(entry);
    setLocation(loc);
    setStep("active");
  }

  // ── Clock out ────────────────────────────────────────────────────────────────

  function isEarlyClockOut(): boolean {
    if (!activeEntry) return false;
    const expectedFinish =
      new Date(activeEntry.clockedInAt).getTime() +
      EXPECTED_SHIFT_HOURS * 3600000;
    const earlyBy = (expectedFinish - Date.now()) / 3600000;
    return earlyBy > EARLY_THRESHOLD_HOURS;
  }

  function attemptClockOut() {
    if (isEarlyClockOut()) {
      setStep("early-note");
    } else {
      finaliseClockOut(null);
    }
  }

  async function finaliseClockOut(note: string | null) {
    if (!activeEntry) return;

    const updatedEntry: ClockEntry = {
      ...activeEntry,
      clockedOutAt: new Date().toISOString(),
      note,
      pendingSync: true,
    };

    await updateQueuedEntry(activeEntry.id, {
      clockedOutAt: updatedEntry.clockedOutAt,
      note,
      pendingSync: true,
    });

    // localStorage fallback
    lsClockOut(activeEntry.id);

    if (isOnline) {
      try {
        const res = await fetch("/api/clock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatedEntry),
        });
        if (res.ok) {
          await updateQueuedEntry(activeEntry.id, { pendingSync: false });
          updatedEntry.pendingSync = false;
        }
      } catch {
        await registerBackgroundSync();
      }
    }

    setActiveEntry(updatedEntry);
    setStep("done");
  }

  // ── Reset ────────────────────────────────────────────────────────────────────

  function reset() {
    setStep("pick");
    setSelected(null);
    setActiveEntry(null);
    setPhoto(null);
    setLocation(null);
    setCameraError(false);
    setSelectedJob(null);
    setJobSearch("");
    setEarlyNote("");
    stopCamera();
  }

  // ── Filtered jobs ────────────────────────────────────────────────────────────

  const filteredJobs = jobs.filter(
    (j) =>
      !jobSearch ||
      j.name.toLowerCase().includes(jobSearch.toLowerCase()) ||
      j.simproJobId.includes(jobSearch)
  );

  // ── Offline banner ───────────────────────────────────────────────────────────

  const OfflineBanner = () =>
    !isOnline ? (
      <div className="bg-amber-900/40 border-b border-amber-700/40 px-4 py-2.5 text-xs text-amber-300 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 inline-block" />
        Offline — clock-in saved locally, will sync on reconnect
        {syncing && <span className="ml-auto text-amber-500">Syncing…</span>}
      </div>
    ) : null;

  // ── Render steps ─────────────────────────────────────────────────────────────

  if (step === "pick") {
    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 p-6">
          <h1 className="mb-1 text-2xl font-bold">Who are you?</h1>
          <p className="mb-6 text-slate-400 text-sm">Tap your name to clock in</p>
          <div className="flex flex-col gap-3">
            {EMPLOYEES.map((emp) => (
              <button
                key={emp.id}
                onClick={() => pickEmployee(emp)}
                className="flex items-center justify-between rounded-xl bg-slate-800 px-5 py-4 text-left transition active:scale-95 hover:bg-slate-700"
              >
                <div>
                  <div className="font-semibold">{emp.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5 capitalize">
                    {emp.role.replace(/_/g, " ")} · ${emp.flatRateHourly}/hr
                  </div>
                </div>
                <span className="text-slate-500">›</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (step === "job") {
    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 p-6">
          <button onClick={reset} className="mb-4 text-slate-500 text-sm">
            ← Back
          </button>
          <h2 className="text-xl font-bold mb-1">
            Hey {selected?.name?.split(" ")[0]}!
          </h2>
          <p className="text-slate-400 text-sm mb-5">Select your job for today</p>

          <input
            type="search"
            placeholder="Search by job name or number…"
            value={jobSearch}
            onChange={(e) => setJobSearch(e.target.value)}
            className="mb-4 w-full rounded-xl bg-slate-800 px-4 py-3 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          {jobsLoading ? (
            <div className="py-8 text-center text-slate-500 text-sm">
              Loading jobs…
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[55vh] overflow-y-auto">
              {filteredJobs.map((job) => (
                <button
                  key={job.id}
                  onClick={() => pickJob(job)}
                  className="flex items-start justify-between rounded-xl bg-slate-800 px-4 py-3.5 text-left transition active:scale-95 hover:bg-slate-700"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-medium text-sm truncate">{job.name}</div>
                    {job.siteAddress && (
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {job.siteAddress}
                      </div>
                    )}
                  </div>
                  <span className="text-slate-500 flex-shrink-0 mt-0.5">›</span>
                </button>
              ))}
              {filteredJobs.length === 0 && !jobsLoading && (
                <p className="py-4 text-center text-slate-500 text-sm">
                  No jobs found
                </p>
              )}
            </div>
          )}

          <button
            onClick={skipJobSelection}
            className="mt-4 w-full rounded-xl border border-slate-700 py-3 text-sm text-slate-400 transition hover:bg-slate-800"
          >
            Continue without selecting a job
          </button>
        </div>
      </div>
    );
  }

  if (step === "camera") {
    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 flex flex-col items-center justify-center gap-6 p-6">
          <div className="text-center">
            <h2 className="text-xl font-bold">
              Hey {selected?.name?.split(" ")[0]}
            </h2>
            {selectedJob && (
              <p className="mt-0.5 text-xs text-blue-400 font-medium">
                {selectedJob.name}
              </p>
            )}
            <p className="mt-1 text-slate-400 text-sm">Take a selfie to clock in</p>
          </div>

          {cameraError ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl bg-slate-800 p-8 text-center">
              <span className="text-4xl">📷</span>
              <p className="text-slate-300 text-sm">
                Camera unavailable — clocking in without photo
              </p>
              <button
                onClick={handleClockInWithoutPhoto}
                className="rounded-xl bg-blue-600 px-6 py-3 font-semibold"
              >
                Clock In Anyway
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 w-full max-w-xs">
              <div className="relative w-full overflow-hidden rounded-2xl bg-slate-900 aspect-square">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover scale-x-[-1]"
                />
              </div>
              <button
                onClick={handleClockIn}
                className="w-full rounded-2xl bg-blue-600 py-5 text-lg font-bold transition active:scale-95 hover:bg-blue-500"
              >
                📍 Clock In
              </button>
            </div>
          )}

          <button
            onClick={() => { setStep("job"); stopCamera(); }}
            className="text-slate-500 text-sm"
          >
            ← Back
          </button>
        </div>
      </div>
    );
  }

  if (step === "active" && activeEntry) {
    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 flex flex-col items-center justify-center gap-8 p-6 text-center">
          <div>
            <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-green-500/20 text-4xl mb-4">
              ✅
            </div>
            <h2 className="text-2xl font-bold">
              {selected?.name?.split(" ")[0]} is clocked in
            </h2>
            <p className="mt-1 text-slate-400 text-sm">
              Since {formatTime(activeEntry.clockedInAt)}
            </p>
          </div>

          <div className="w-full max-w-xs rounded-2xl bg-slate-800 p-5 text-left space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Time on site</span>
              <span className="font-semibold tabular-nums">
                {formatDuration(activeEntry.clockedInAt, null)}
              </span>
            </div>
            {activeEntry.jobName && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Job</span>
                <span className="text-xs text-slate-300 text-right max-w-[55%] truncate">
                  {activeEntry.jobName}
                </span>
              </div>
            )}
            {activeEntry.locationLabel && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Location</span>
                <span className="font-mono text-xs text-slate-300">
                  {activeEntry.locationLabel}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Photo</span>
              <span>{activeEntry.photoDataUrl ? "✓ Captured" : "No camera"}</span>
            </div>
            {activeEntry.pendingSync && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Sync</span>
                <span className="text-amber-400 text-xs">Pending</span>
              </div>
            )}
          </div>

          <div className="w-full max-w-xs flex flex-col gap-3">
            <button
              onClick={attemptClockOut}
              className="w-full rounded-2xl bg-red-600 py-5 text-lg font-bold transition active:scale-95 hover:bg-red-500"
            >
              🔴 Clock Out
            </button>
            <button onClick={reset} className="text-slate-500 text-sm">
              Not you?
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === "early-note") {
    const expectedFinish = activeEntry
      ? new Date(
          new Date(activeEntry.clockedInAt).getTime() +
            EXPECTED_SHIFT_HOURS * 3600000
        )
      : null;
    const earlyByMins = expectedFinish
      ? Math.round((expectedFinish.getTime() - Date.now()) / 60000)
      : 0;

    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 flex flex-col items-center justify-center gap-6 p-6">
          <div className="text-center">
            <div className="text-4xl mb-3">⚠️</div>
            <h2 className="text-xl font-bold">Early clock-out</h2>
            <p className="mt-1 text-slate-400 text-sm">
              You're leaving{" "}
              {earlyByMins >= 60
                ? `${Math.floor(earlyByMins / 60)}h ${earlyByMins % 60}m`
                : `${earlyByMins}m`}{" "}
              ahead of schedule.
            </p>
          </div>

          <div className="w-full max-w-sm">
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Reason for early finish <span className="text-red-400">*</span>
            </label>
            <textarea
              value={earlyNote}
              onChange={(e) => setEarlyNote(e.target.value)}
              placeholder="e.g. Job completed early, material delay, unwell…"
              rows={4}
              className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          <div className="w-full max-w-sm flex flex-col gap-3">
            <button
              onClick={() => finaliseClockOut(earlyNote.trim() || null)}
              disabled={!earlyNote.trim()}
              className="w-full rounded-2xl bg-red-600 py-4 font-bold transition active:scale-95 hover:bg-red-500 disabled:opacity-40"
            >
              Confirm Clock Out
            </button>
            <button
              onClick={() => setStep("active")}
              className="text-slate-500 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === "done" && activeEntry) {
    return (
      <div className="flex min-h-screen flex-col">
        <OfflineBanner />
        <div className="flex-1 flex flex-col items-center justify-center gap-6 p-6 text-center">
          <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-slate-700 text-4xl">
            👋
          </div>
          <div>
            <h2 className="text-2xl font-bold">See you tomorrow!</h2>
            <p className="mt-1 text-slate-400 text-sm">{selected?.name}</p>
          </div>

          <div className="w-full max-w-xs rounded-2xl bg-slate-800 p-5 text-left space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Clocked in</span>
              <span>{formatTime(activeEntry.clockedInAt)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Clocked out</span>
              <span>{formatTime(activeEntry.clockedOutAt!)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold">
              <span className="text-slate-400">Total</span>
              <span>
                {formatDuration(activeEntry.clockedInAt, activeEntry.clockedOutAt)}
              </span>
            </div>
            {activeEntry.jobName && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Job</span>
                <span className="text-xs text-slate-300 text-right max-w-[60%] truncate">
                  {activeEntry.jobName}
                </span>
              </div>
            )}
            {activeEntry.note && (
              <div className="flex flex-col gap-1 text-sm">
                <span className="text-slate-400">Note</span>
                <span className="text-xs text-slate-300 italic">
                  {activeEntry.note}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Sync</span>
              <span
                className={
                  activeEntry.pendingSync ? "text-amber-400 text-xs" : "text-green-400 text-xs"
                }
              >
                {activeEntry.pendingSync ? "Pending sync" : "Saved"}
              </span>
            </div>
          </div>

          <button
            onClick={reset}
            className="w-full max-w-xs rounded-2xl bg-slate-700 py-4 font-semibold transition hover:bg-slate-600"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return null;
}
