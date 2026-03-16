-- ── Employees ────────────────────────────────────────────────────────────────
-- Each row maps to a Supabase auth user (id = auth.users.id)
CREATE TABLE IF NOT EXISTS employees (
  id              UUID PRIMARY KEY,   -- same as auth.users.id
  name            TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'tradesperson',
  user_role       TEXT NOT NULL DEFAULT 'employee',  -- employee | supervisor | hr
  email           TEXT UNIQUE,
  flat_rate_hourly NUMERIC(10,2),
  simpro_employee_id TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ── Clock entries ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clock_entries (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id       TEXT NOT NULL,
  employee_name     TEXT NOT NULL,
  clocked_in_at     TIMESTAMPTZ NOT NULL,
  clocked_out_at    TIMESTAMPTZ,
  lat               DOUBLE PRECISION,
  lng               DOUBLE PRECISION,
  location_label    TEXT,
  photo_data_url    TEXT,
  job_id            TEXT,
  job_name          TEXT,
  note              TEXT,
  synced_to_simpro  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── Simpro job cache ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS simpro_jobs_cache (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simpro_job_id   TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  site_address    TEXT,
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  cached_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ── Row-level security ────────────────────────────────────────────────────────
ALTER TABLE employees          ENABLE ROW LEVEL SECURITY;
ALTER TABLE clock_entries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE simpro_jobs_cache  ENABLE ROW LEVEL SECURITY;

-- Employees: each user reads their own row; HR can read all
CREATE POLICY "employees_self_read" ON employees
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "employees_hr_read" ON employees
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM employees e
      WHERE e.id = auth.uid() AND e.user_role IN ('hr', 'supervisor')
    )
  );

-- Clock entries: employees insert their own; HR/supervisors read all
CREATE POLICY "clock_entries_insert" ON clock_entries
  FOR INSERT WITH CHECK (employee_id = auth.uid()::text);

CREATE POLICY "clock_entries_self_read" ON clock_entries
  FOR SELECT USING (employee_id = auth.uid()::text);

CREATE POLICY "clock_entries_hr_read" ON clock_entries
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM employees e
      WHERE e.id = auth.uid() AND e.user_role IN ('hr', 'supervisor')
    )
  );

-- Simpro cache: any authenticated user can read
CREATE POLICY "simpro_cache_read" ON simpro_jobs_cache
  FOR SELECT USING (auth.role() = 'authenticated');

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_clock_entries_employee   ON clock_entries(employee_id);
CREATE INDEX IF NOT EXISTS idx_clock_entries_clocked_in ON clock_entries(clocked_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_clock_entries_sync       ON clock_entries(synced_to_simpro) WHERE clocked_out_at IS NOT NULL;
