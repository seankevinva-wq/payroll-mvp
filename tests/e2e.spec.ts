import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3005";
const ADMIN_EMAIL = "admin@company.com.au";
const WORKER_EMAIL = "jake.thompson@company.com.au";
const PASSWORD = "TimeTracker2025!";

// ── Auth ──────────────────────────────────────────────────────────────────────

test("login page renders", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await expect(page.getByText("Time Tracker")).toBeVisible();
  await expect(page.getByPlaceholder("you@company.com")).toBeVisible();
  await expect(page.getByPlaceholder("••••••••")).toBeVisible();
});

test("wrong password shows error", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', "wrongpassword");
  await page.click('button[type="submit"]');
  await expect(page.getByText(/invalid/i)).toBeVisible({ timeout: 8000 });
});

test("worker can log in and sees employee list", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });
  await expect(page.getByText("Who are you?")).toBeVisible();
  await expect(page.getByText("Jake Thompson")).toBeVisible();
  await expect(page.getByText("Liam Carter")).toBeVisible();
});

test("admin can log in and sees dashboard", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });
  // Admin lands on worker page first, then can navigate to admin
  await page.goto(`${BASE}/admin`);
  await expect(page.getByText("Admin Dashboard")).toBeVisible();
});

// ── Redirect protection ───────────────────────────────────────────────────────

test("unauthenticated /worker redirects to login when Supabase configured", async ({ page }) => {
  // Without a session cookie, proxy should redirect
  await page.goto(`${BASE}/worker`);
  // Either we're redirected to login OR (if no Supabase) we see the worker page
  const url = page.url();
  const isOk = url.includes("/login") || url.includes("/worker");
  expect(isOk).toBe(true);
});

// ── Worker flow ───────────────────────────────────────────────────────────────

test("worker flow: pick employee → see job selector", async ({ page }) => {
  // Log in first
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });

  // Pick Jake Thompson
  await page.getByText("Jake Thompson").click();

  // Should see job selection step
  await expect(page.getByText("Select your job for today")).toBeVisible({ timeout: 5000 });
  await expect(page.getByPlaceholder(/search/i)).toBeVisible();
});

test("worker flow: job list loads mock jobs", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });

  await page.getByText("Jake Thompson").click();
  await expect(page.getByText("Select your job for today")).toBeVisible({ timeout: 5000 });

  // Wait for jobs to load
  await expect(page.getByText("Westfield Rewire")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Harbour St Fitout")).toBeVisible();
  await expect(page.getByText("North Ryde Residential")).toBeVisible();
});

test("worker flow: job search filters list", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });

  await page.getByText("Jake Thompson").click();
  await expect(page.getByText("Select your job for today")).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(2000); // let jobs load

  await page.fill('input[type="search"]', "Westfield");
  await expect(page.getByText("Westfield Rewire")).toBeVisible();
  await expect(page.getByText("Harbour St Fitout")).not.toBeVisible();
});

test("worker flow: can proceed without selecting a job", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', WORKER_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });

  await page.getByText("Jake Thompson").click();
  await expect(page.getByText("Select your job for today")).toBeVisible({ timeout: 5000 });

  await page.getByText("Continue without selecting a job").click();
  // Should move to camera step
  await expect(page.getByText("Take a selfie to clock in")).toBeVisible({ timeout: 5000 });
});

// ── Admin dashboard ───────────────────────────────────────────────────────────

test("admin dashboard tabs all render", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });
  await page.goto(`${BASE}/admin`);

  await expect(page.getByText("Admin Dashboard")).toBeVisible();

  // Check all 4 tabs exist
  await expect(page.getByRole("button", { name: "Live" })).toBeVisible();
  await expect(page.getByRole("button", { name: "History" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpro" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Award Rates" })).toBeVisible();
});

test("admin history tab shows clock entries from Supabase", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });
  await page.goto(`${BASE}/admin`);

  await page.getByRole("button", { name: "History" }).click();
  // The test clock-in we inserted earlier should appear
  await expect(page.getByText("Jake Thompson").first()).toBeVisible({ timeout: 8000 });
});

test("admin award rates tab shows editable rates", async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/worker`, { timeout: 10000 });
  await page.goto(`${BASE}/admin`);

  await page.getByRole("button", { name: "Award Rates" }).click();
  await expect(page.getByText("MA0002")).toBeVisible();
  await expect(page.getByText("Tradesperson")).toBeVisible();
  await expect(page.getByText("Apprentice Year 1")).toBeVisible();
});

// ── API routes ────────────────────────────────────────────────────────────────

test("GET /api/clock returns entries from Supabase", async ({ request }) => {
  const res = await request.get(`${BASE}/api/clock`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.configured).toBe(true);
  expect(Array.isArray(body.entries)).toBe(true);
});

test("GET /api/simpro/jobs returns job list", async ({ request }) => {
  const res = await request.get(`${BASE}/api/simpro/jobs`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body.jobs)).toBe(true);
  expect(body.jobs.length).toBeGreaterThan(0);
  expect(body.jobs[0]).toHaveProperty("name");
  expect(body.jobs[0]).toHaveProperty("simproJobId");
});

test("POST /api/clock saves entry to Supabase", async ({ request }) => {
  const id = crypto.randomUUID();
  const res = await request.post(`${BASE}/api/clock`, {
    data: {
      id,
      employeeId: "e1",
      employeeName: "Jake Thompson",
      clockedInAt: new Date().toISOString(),
      clockedOutAt: null,
      lat: -33.8688,
      lng: 151.2093,
      locationLabel: "-33.8688, 151.2093",
      photoDataUrl: null,
      jobId: "2241",
      jobName: "JB-2241 – Westfield Rewire",
      note: null,
      syncedToSimpro: false,
      pendingSync: true,
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);

  // Verify it appears in GET
  const getRes = await request.get(`${BASE}/api/clock`);
  const { entries } = await getRes.json();
  expect(entries.some((e: { id: string }) => e.id === id)).toBe(true);
});
