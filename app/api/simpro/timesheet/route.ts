import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase";

// ── POST /api/simpro/timesheet ────────────────────────────────────────────────
// Manually pushes a completed clock entry to Simpro work orders.
// Used by the admin dashboard "Retry" button.

export async function POST(request: NextRequest) {
  const baseUrl = process.env.SIMPRO_BASE_URL;
  const companyId = process.env.SIMPRO_COMPANY_ID;
  const apiKey = process.env.SIMPRO_API_KEY;

  if (!baseUrl || !companyId || !apiKey) {
    return NextResponse.json(
      { success: false, error: "Simpro credentials not configured" },
      { status: 503 }
    );
  }

  try {
    const { employeeId, jobId, startTime, endTime, entryId, note } =
      await request.json();

    const hours =
      (new Date(endTime).getTime() - new Date(startTime).getTime()) / 3600000;

    const res = await fetch(
      `${baseUrl}/api/v1.0/companies/${companyId}/jobs/${jobId}/sections/1/costCenters/1/workOrders/`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          Date: new Date(startTime).toISOString().split("T")[0],
          StartTime: startTime,
          EndTime: endTime,
          Quantity: Math.round(hours * 100) / 100,
          EmployeeID: employeeId,
          Notes: note ?? "",
        }),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Simpro ${res.status}: ${text}`);
    }

    // Mark synced in Supabase
    if (entryId && isSupabaseConfigured()) {
      const supabase = createSupabaseAdminClient();
      await supabase
        .from("clock_entries")
        .update({ synced_to_simpro: true })
        .eq("id", entryId);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/simpro/timesheet error:", err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
