"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import { EMPLOYEES } from "@/lib/mock-data";
import {
  getActiveEntry,
  clockIn,
  clockOut,
  formatDuration,
  formatTime,
} from "@/lib/store";
import { Employee, ClockEntry } from "@/lib/types";

type Step = "pick" | "camera" | "active" | "done";

export default function WorkerPage() {
  const [step, setStep] = useState<Step>("pick");
  const [selected, setSelected] = useState<Employee | null>(null);
  const [activeEntry, setActiveEntry] = useState<ClockEntry | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [location, setLocation] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [cameraError, setCameraError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Tick every 30s to update elapsed time
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  function pickEmployee(emp: Employee) {
    setSelected(emp);
    const existing = getActiveEntry(emp.id);
    if (existing) {
      setActiveEntry(existing);
      setStep("active");
    } else {
      setStep("camera");
      startCamera();
    }
  }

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

  async function getLocation(): Promise<{ lat: number; lng: number; label: string } | null> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        }),
        () => resolve(null),
        { timeout: 8000 }
      );
    });
  }

  async function handleClockIn() {
    const photoData = capturePhoto();
    const loc = await getLocation();
    stopCamera();
    if (selected) {
      const entry = clockIn(selected.id, selected.name, loc?.lat ?? null, loc?.lng ?? null, loc?.label ?? null, photoData);
      setActiveEntry(entry);
      setPhoto(photoData);
      setLocation(loc);
      setStep("active");
    }
  }

  function handleClockOut() {
    if (activeEntry) {
      const updated = clockOut(activeEntry.id);
      setActiveEntry(updated);
      setStep("done");
    }
  }

  function reset() {
    setStep("pick");
    setSelected(null);
    setActiveEntry(null);
    setPhoto(null);
    setLocation(null);
    setCameraError(false);
    stopCamera();
  }

  if (step === "pick") {
    return (
      <div className="flex min-h-screen flex-col p-6">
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
    );
  }

  if (step === "camera") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
        <div className="text-center">
          <h2 className="text-xl font-bold">Hey {selected?.name?.split(" ")[0]} 👋</h2>
          <p className="mt-1 text-slate-400 text-sm">Take a selfie to clock in</p>
        </div>

        {cameraError ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-slate-800 p-8 text-center">
            <span className="text-4xl">📷</span>
            <p className="text-slate-300 text-sm">Camera unavailable — clocking in without photo</p>
            <button
              onClick={async () => {
                const loc = await getLocation();
                if (selected) {
                  const entry = clockIn(selected.id, selected.name, loc?.lat ?? null, loc?.lng ?? null, loc?.label ?? null, null);
                  setActiveEntry(entry);
                  setStep("active");
                }
              }}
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

        <button onClick={reset} className="text-slate-500 text-sm">← Back</button>
      </div>
    );
  }

  if (step === "active" && activeEntry) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6 text-center">
        <div>
          <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-green-500/20 text-4xl mb-4">
            ✅
          </div>
          <h2 className="text-2xl font-bold">{selected?.name?.split(" ")[0]} is clocked in</h2>
          <p className="mt-1 text-slate-400 text-sm">Since {formatTime(activeEntry.clockedInAt)}</p>
        </div>

        <div className="w-full max-w-xs rounded-2xl bg-slate-800 p-5 text-left space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-slate-400">Time on site</span>
            <span className="font-semibold tabular-nums">
              {formatDuration(activeEntry.clockedInAt, null)}
            </span>
          </div>
          {activeEntry.locationLabel && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Location</span>
              <span className="font-mono text-xs text-slate-300">{activeEntry.locationLabel}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-slate-400">Photo</span>
            <span>{activeEntry.photoDataUrl ? "✓ Captured" : "No camera"}</span>
          </div>
        </div>

        <div className="w-full max-w-xs flex flex-col gap-3">
          <button
            onClick={handleClockOut}
            className="w-full rounded-2xl bg-red-600 py-5 text-lg font-bold transition active:scale-95 hover:bg-red-500"
          >
            🔴 Clock Out
          </button>
          <button onClick={reset} className="text-slate-500 text-sm">Not you?</button>
        </div>
      </div>
    );
  }

  if (step === "done" && activeEntry) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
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
            <span>{formatDuration(activeEntry.clockedInAt, activeEntry.clockedOutAt)}</span>
          </div>
        </div>

        <button
          onClick={reset}
          className="w-full max-w-xs rounded-2xl bg-slate-700 py-4 font-semibold transition hover:bg-slate-600"
        >
          Done
        </button>
      </div>
    );
  }

  return null;
}
