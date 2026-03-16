import { NextResponse } from "next/server";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase";
import type { SimproJob } from "@/lib/types";

const CACHE_TTL_MINUTES = 15;

// ── GET /api/simpro/jobs ──────────────────────────────────────────────────────

export async function GET() {
  // 1. Try the Supabase cache
  if (isSupabaseConfigured()) {
    try {
      const supabase = createSupabaseAdminClient();
      const cutoff = new Date(
        Date.now() - CACHE_TTL_MINUTES * 60 * 1000
      ).toISOString();

      const { data: cached } = await supabase
        .from("simpro_jobs_cache")
        .select("*")
        .gt("cached_at", cutoff)
        .order("name");

      if (cached && cached.length > 0) {
        const jobs: SimproJob[] = cached.map(rowToJob);
        return NextResponse.json({ jobs, source: "cache" });
      }
    } catch (err) {
      console.error("Supabase cache read failed:", err);
    }
  }

  // 2. Try the live Simpro API
  const baseUrl = process.env.SIMPRO_BASE_URL;
  const companyId = process.env.SIMPRO_COMPANY_ID;
  const apiKey = process.env.SIMPRO_API_KEY;

  if (baseUrl && companyId && apiKey) {
    try {
      const res = await fetch(
        `${baseUrl}/api/v1.0/companies/${companyId}/jobs/?status=active&pageSize=200`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          next: { revalidate: 0 },
        }
      );

      if (!res.ok) throw new Error(`Simpro returned ${res.status}`);

      const data = await res.json();
      const raw: Record<string, unknown>[] = data.result ?? data ?? [];

      const jobs: SimproJob[] = raw.map((j) => ({
        id: String(j.ID),
        simproJobId: String(j.ID),
        name: `${j.ID} – ${(j.Name as string) ?? (j.SiteAddress as string) ?? "Unknown Job"}`,
        siteAddress: (j.SiteAddress as string) ?? null,
        lat: null,
        lng: null,
      }));

      // Refresh cache
      if (isSupabaseConfigured() && jobs.length > 0) {
        refreshCache(jobs).catch(console.error);
      }

      return NextResponse.json({ jobs, source: "simpro" });
    } catch (err) {
      console.error("Simpro jobs API error:", err);
    }
  }

  // 3. Fall back to mock data
  return NextResponse.json({ jobs: MOCK_JOBS, source: "mock" });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function rowToJob(row: Record<string, unknown>): SimproJob {
  return {
    id: row.id as string,
    simproJobId: row.simpro_job_id as string,
    name: row.name as string,
    siteAddress: (row.site_address as string) ?? null,
    lat: (row.lat as number) ?? null,
    lng: (row.lng as number) ?? null,
  };
}

async function refreshCache(jobs: SimproJob[]) {
  const supabase = createSupabaseAdminClient();
  // Clear stale cache
  await supabase.from("simpro_jobs_cache").delete().lt(
    "cached_at",
    new Date(Date.now() - CACHE_TTL_MINUTES * 60 * 1000).toISOString()
  );
  // Insert fresh
  await supabase.from("simpro_jobs_cache").upsert(
    jobs.map((j) => ({
      simpro_job_id: j.simproJobId,
      name: j.name,
      site_address: j.siteAddress,
      lat: j.lat,
      lng: j.lng,
      cached_at: new Date().toISOString(),
    })),
    { onConflict: "simpro_job_id" }
  );
}

// ── Mock fallback (when Simpro credentials not yet configured) ────────────────

const MOCK_JOBS: SimproJob[] = [
  {
    id: "2241",
    simproJobId: "2241",
    name: "JB-2241 – Westfield Rewire",
    siteAddress: "Westfield Shopping Centre, Sydney NSW",
    lat: null,
    lng: null,
  },
  {
    id: "2189",
    simproJobId: "2189",
    name: "JB-2189 – Harbour St Fitout",
    siteAddress: "100 Harbour St, Sydney NSW",
    lat: null,
    lng: null,
  },
  {
    id: "2305",
    simproJobId: "2305",
    name: "JB-2305 – North Ryde Residential",
    siteAddress: "42 Epping Rd, North Ryde NSW",
    lat: null,
    lng: null,
  },
  {
    id: "2310",
    simproJobId: "2310",
    name: "JB-2310 – Parramatta Office Block",
    siteAddress: "1 Parramatta Square, Parramatta NSW",
    lat: null,
    lng: null,
  },
  {
    id: "2318",
    simproJobId: "2318",
    name: "JB-2318 – Chatswood Data Centre",
    siteAddress: "8 Thomas St, Chatswood NSW",
    lat: null,
    lng: null,
  },
];
