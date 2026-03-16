/**
 * Seed script — creates Supabase auth users + employee records for all 10 staff
 * plus one HR admin (Wioletta).
 *
 * Run AFTER executing supabase/schema.sql in the SQL editor.
 *
 * Usage:
 *   npx tsx scripts/seed.ts
 */

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Missing env vars. Make sure .env.local is present.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ── Seed data ─────────────────────────────────────────────────────────────────

const DEFAULT_PASSWORD = "TimeTracker2025!";

const STAFF: {
  name: string;
  email: string;
  role: string;
  userRole: "employee" | "supervisor" | "hr";
  flatRateHourly: number;
}[] = [
  // HR Admin
  {
    name: "Wioletta (Admin)",
    email: "admin@company.com.au",
    role: "tradesperson",
    userRole: "hr",
    flatRateHourly: 0,
  },
  // Tradespeople
  {
    name: "Jake Thompson",
    email: "jake.thompson@company.com.au",
    role: "tradesperson",
    userRole: "employee",
    flatRateHourly: 55,
  },
  {
    name: "Liam Carter",
    email: "liam.carter@company.com.au",
    role: "tradesperson",
    userRole: "employee",
    flatRateHourly: 52,
  },
  {
    name: "Dylan Thomas",
    email: "dylan.thomas@company.com.au",
    role: "tradesperson",
    userRole: "employee",
    flatRateHourly: 50,
  },
  // Apprentices
  {
    name: "Noah Williams",
    email: "noah.williams@company.com.au",
    role: "apprentice_yr4",
    userRole: "employee",
    flatRateHourly: 38,
  },
  {
    name: "Ethan Brown",
    email: "ethan.brown@company.com.au",
    role: "apprentice_yr3",
    userRole: "employee",
    flatRateHourly: 32,
  },
  {
    name: "Mason Davis",
    email: "mason.davis@company.com.au",
    role: "apprentice_yr3",
    userRole: "employee",
    flatRateHourly: 31,
  },
  {
    name: "Oliver Wilson",
    email: "oliver.wilson@company.com.au",
    role: "apprentice_yr2",
    userRole: "employee",
    flatRateHourly: 26,
  },
  {
    name: "Lucas Moore",
    email: "lucas.moore@company.com.au",
    role: "apprentice_yr2",
    userRole: "employee",
    flatRateHourly: 25,
  },
  {
    name: "Aiden Taylor",
    email: "aiden.taylor@company.com.au",
    role: "apprentice_yr1",
    userRole: "employee",
    flatRateHourly: 20,
  },
  {
    name: "Caleb Anderson",
    email: "caleb.anderson@company.com.au",
    role: "apprentice_yr1",
    userRole: "employee",
    flatRateHourly: 20,
  },
];

// ── Main ──────────────────────────────────────────────────────────────────────

async function seed() {
  console.log(`\nSeeding ${STAFF.length} users to ${SUPABASE_URL}\n`);

  const results: { name: string; email: string; status: string }[] = [];

  for (const person of STAFF) {
    process.stdout.write(`  Creating ${person.name}… `);

    // 1. Create auth user
    const { data: authData, error: authError } =
      await supabase.auth.admin.createUser({
        email: person.email,
        password: DEFAULT_PASSWORD,
        email_confirm: true, // skip confirmation email
      });

    if (authError) {
      // Already exists — look up the existing user
      if (authError.message.includes("already been registered")) {
        const { data: list } = await supabase.auth.admin.listUsers();
        const existing = list?.users.find((u) => u.email === person.email);
        if (existing) {
          await upsertEmployee(existing.id, person);
          console.log("⚠ already existed, updated employee record");
          results.push({ name: person.name, email: person.email, status: "updated" });
          continue;
        }
      }
      console.log(`✗ auth error: ${authError.message}`);
      results.push({ name: person.name, email: person.email, status: `FAILED: ${authError.message}` });
      continue;
    }

    const userId = authData.user!.id;

    // 2. Insert employee record
    const empError = await upsertEmployee(userId, person);
    if (empError) {
      console.log(`✗ employee insert error: ${empError.message}`);
      results.push({ name: person.name, email: person.email, status: `FAILED (employee row): ${empError.message}` });
      continue;
    }

    console.log("✓");
    results.push({ name: person.name, email: person.email, status: "created" });
  }

  // ── Summary ─────────────────────────────────────────────────────────────────

  console.log("\n─────────────────────────────────────────────────────");
  console.log("Seed complete\n");
  console.log(`Default password for all accounts: ${DEFAULT_PASSWORD}\n`);
  console.log("Login credentials:");
  results.forEach((r) => {
    const icon = r.status.startsWith("FAILED") ? "✗" : "✓";
    console.log(`  ${icon} ${r.name.padEnd(22)} ${r.email}`);
  });
  console.log("\nAdmin login (HR dashboard access):");
  console.log(`  Email:    admin@company.com.au`);
  console.log(`  Password: ${DEFAULT_PASSWORD}`);
  console.log("\nChange passwords in Supabase → Authentication → Users");
  console.log("─────────────────────────────────────────────────────\n");
}

async function upsertEmployee(
  userId: string,
  person: (typeof STAFF)[number]
): Promise<{ message: string } | null> {
  const { error } = await supabase.from("employees").upsert(
    {
      id: userId,
      name: person.name,
      role: person.role,
      user_role: person.userRole,
      email: person.email,
      flat_rate_hourly: person.flatRateHourly,
    },
    { onConflict: "id" }
  );
  return error;
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
