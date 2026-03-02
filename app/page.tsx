import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Time Tracker</h1>
        <p className="mt-2 text-slate-400">Select your role to continue</p>
      </div>

      <div className="flex w-full max-w-xs flex-col gap-4">
        <Link
          href="/worker"
          className="flex flex-col items-center gap-2 rounded-2xl bg-blue-600 px-8 py-6 text-center font-semibold text-white transition hover:bg-blue-500 active:scale-95"
        >
          <span className="text-4xl">👷</span>
          <span className="text-xl">I'm a Worker</span>
          <span className="text-sm font-normal text-blue-200">Clock in / out</span>
        </Link>

        <Link
          href="/admin"
          className="flex flex-col items-center gap-2 rounded-2xl bg-slate-700 px-8 py-6 text-center font-semibold text-white transition hover:bg-slate-600 active:scale-95"
        >
          <span className="text-4xl">🗂️</span>
          <span className="text-xl">Admin Dashboard</span>
          <span className="text-sm font-normal text-slate-400">View team &amp; payroll</span>
        </Link>
      </div>
    </div>
  );
}
