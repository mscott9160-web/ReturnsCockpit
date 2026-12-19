import { defineConfig, devices } from "@playwright/test";

const supabaseUrl = process.env.E2E_SUPABASE_URL ?? "";
const supabaseKey = process.env.E2E_SUPABASE_ANON_KEY ?? "";

// These tests create users and replace ledgers, so they must never reach a hosted project.
if (supabaseUrl && !["127.0.0.1", "localhost"].includes(new URL(supabaseUrl).hostname))
  throw new Error("E2E_SUPABASE_URL must point to a local Supabase.");

// Values set here override any .env file, so the demo build never connects to Supabase.
const appServer = (name: string, port: number, url: string, key: string) => {
  const outDir = `node_modules/.tmp/e2e-${name}`;
  return {
    command: `npx vite build --outDir ${outDir} --emptyOutDir && npx vite preview --outDir ${outDir} --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key },
    reuseExistingServer: false,
  };
};

// The first two need only Chromium. CI also installs Firefox and WebKit, the engine in Safari.
const demoDevices = [
  "Desktop Chrome",
  "Pixel 7",
  ...(process.env.CI ? ["Desktop Firefox", "Desktop Safari", "iPhone 15"] : []),
];

const signedInDevices = process.env.CI ? ["Desktop Firefox", "Desktop Safari", "iPhone 15"] : [];

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: supabaseUrl
    ? [
        {
          name: "supabase",
          testMatch: ["signed-in.spec.ts", "access.spec.ts", "large-ledger.spec.ts"],
          use: { baseURL: "http://localhost:4188" },
        },
        // The access tests use no browser, so they run only once, above.
        ...signedInDevices.map((device) => ({
          name: device,
          testMatch: ["signed-in.spec.ts", "large-ledger.spec.ts"],
          use: { ...devices[device], baseURL: "http://localhost:4188" },
        })),
      ]
    : demoDevices.map((device) => ({
        name: device,
        testMatch: "demo.spec.ts",
        use: { ...devices[device], baseURL: "http://localhost:4189" },
      })),
  webServer: supabaseUrl
    ? appServer("supabase", 4188, supabaseUrl, supabaseKey)
    : appServer("demo", 4189, "", ""),
});
