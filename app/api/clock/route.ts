import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase";
import type { ClockEntry } from "@/lib/types";

// ── POST /api/clock ──────────────────────────────────────────────────────────
// Receives a clock entry from the client (online flush or direct save)

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase not configured" },
      { status: 503 }
    );
  }

  try {
    const entry: ClockEntry = await request.json();
    const supabase = createSupabaseAdminClient();

    const { error } = await supabase.from("clock_entries").upsert(
      {
        id: entry.id,
        employee_id: entry.employeeId,
        employee_name: entry.employeeName,
        clocked_in_at: entry.clockedInAt,
        clocked_out_at: entry.clockedOutAt ?? null,
        lat: entry.lat,
        lng: entry.lng,
        location_label: entry.locationLabel,
        photo_data_url: entry.photoDataUrl,
        job_id: entry.jobId,
        job_name: entry.jobName,
        note: entry.note,
        synced_to_simpro: false,
      },
      { onConflict: "id" }
    );

    if (error) throw error;

    // If complete (clocked out with a job), fire Simpro push in background
    if (entry.clockedOutAt && entry.jobId) {
      pushToSimpro(entry).catch(console.error);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/clock error:", err);
    return NextResponse.json(
      { error: "Failed to save clock entry" },
      { status: 500 }
    );
  }
}

// ── GET /api/clock ───────────────────────────────────────────────────────────
// Returns clock entries for the admin dashboard

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ entries: [], configured: false });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "200"), 500);

    const { data, error } = await supabase
      .from("clock_entries")
      .select("*")
      .order("clocked_in_at", { ascending: false })
      .limit(limit);

    if (error) throw error;

    const entries: ClockEntry[] = (data ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      clockedInAt: row.clocked_in_at,
      clockedOutAt: row.clocked_out_at ?? null,
      lat: row.lat ?? null,
      lng: row.lng ?? null,
      locationLabel: row.location_label ?? null,
      photoDataUrl: row.photo_data_url ?? null,
      jobId: row.job_id ?? null,
      jobName: row.job_name ?? null,
      note: row.note ?? null,
      syncedToSimpro: row.synced_to_simpro ?? false,
    }));

    return NextResponse.json({ entries, configured: true });
  } catch (err) {
    console.error("GET /api/clock error:", err);
    return NextResponse.json(
      { error: "Failed to fetch entries" },
      { status: 500 }
    );
  }
}

// ── Simpro push helper ───────────────────────────────────────────────────────

async function pushToSimpro(entry: ClockEntry): Promise<void> {
  const baseUrl = process.env.SIMPRO_BASE_URL;
  const companyId = process.env.SIMPRO_COMPANY_ID;
  const apiKey = process.env.SIMPRO_API_KEY;
  if (!baseUrl || !companyId || !apiKey || !entry.clockedOutAt) return;

  const startTime = new Date(entry.clockedInAt);
  const endTime = new Date(entry.clockedOutAt);
  const hours = (endTime.getTime() - startTime.getTime()) / 3600000;

  // Note: real jobs need correct section/cost-center IDs from Simpro.
  // Defaults to section 1 / cost-center 1; adjust once job structure is known.
  const url = `${baseUrl}/api/v1.0/companies/${companyId}/jobs/${entry.jobId}/sections/1/costCenters/1/workOrders/`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      Date: startTime.toISOString().split("T")[0],
      StartTime: startTime.toISOString(),
      EndTime: endTime.toISOString(),
      Quantity: Math.round(hours * 100) / 100,
      EmployeeID: entry.employeeId,
      Notes: entry.note ?? "",
    }),
  });

  if (res.ok) {
    const supabase = createSupabaseAdminClient();
    await supabase
      .from("clock_entries")
      .update({ synced_to_simpro: true })
      .eq("id", entry.id);
  } else {
    const text = await res.text();
    console.error(`Simpro push failed for ${entry.id}: ${res.status} ${text}`);
  }
}
