// Whole-loop smoke test. Drives the app the way a person would and prints a
// deterministic transcript of what they see. Run from the repo root after
// `npm run build`:
//   npx -y -p playwright@1.64.1 node test/e2e/core-flow.mjs > transcript.txt
// E2E_SHOTS=output/wave2 also writes a screenshot per step.
//
// It serves dist/ (or E2E_DIST) with `vite preview` on port 4401 (or E2E_PORT), uses a fresh
// browser profile per viewport and blocks every non-local request. The two
// API routes are stubbed so the run needs no keys and no network:
//   /api/resolve-save  answers with one candidate taken from the caption
//   /api/events        answers with no events
//
// The loop at 390x844: paste a caption in Saved -> "Is this the place?" ->
// Yes -> it is saved on the List and in the Map's band -> in Tonight's three ->
// Go tonight -> I went -> how was it -> Keep it 1st -> the band says so -> List
// and You count up -> reload: all kept.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PORT = Number(process.env.E2E_PORT) || 4401;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = process.env.E2E_SHOTS ? join(ROOT, process.env.E2E_SHOTS) : "";
const CAPTION = "Best sandwich in the city, Primanti Bros before the game";

// Prefer the pinned `npx -p playwright` copy on PATH so a stray local install
// of another version cannot change the transcript.
async function loadPlaywright() {
  let bin = "";
  try { bin = realpathSync(execSync("command -v playwright", { encoding: "utf8" }).trim()); } catch { /* Not run via npx. */ }
  if (bin) return import(pathToFileURL(join(dirname(bin), "index.mjs")).href);
  return import("playwright");
}

async function waitForServer(server) {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode != null) throw new Error("vite preview exited early");
    try { if ((await fetch(ORIGIN)).ok) return; } catch { /* Still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No server on ${ORIGIN}`);
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

// Visible headings, notices and controls, in DOM order.
function snapshot() {
  const visible = (el) => el.checkVisibility?.() !== false && el.getClientRects().length > 0;
  const text = (el) => (el.getAttribute("aria-label") || el.innerText || el.value || "").replace(/\s+/g, " ").trim();
  const pick = (selector) => [...document.querySelectorAll(selector)].filter(visible).map(text).filter(Boolean);
  return {
    hash: location.hash || "(none)",
    headings: pick("h1, h2, h3"),
    notices: pick('[role="status"], [role="alert"], .notice'),
    buttons: [...document.querySelectorAll("button")].filter(visible).map((el) => {
      const flags = [el.disabled && "disabled", el.getAttribute("aria-pressed") === "true" && "pressed", el.getAttribute("aria-current") && "current"].filter(Boolean);
      return text(el) + (flags.length ? ` [${flags.join(",")}]` : "");
    }),
    links: pick("a[href]"),
    sheet: pick(".sheet .sheet-title, .sheet [aria-label]:is(section)"),
    mapCanvas: !!document.querySelector(".world-map canvas"),
    count: pick(".home-way, .list-city b, .you-town").join(" | "),
  };
}

async function run(chromium, [width, height], out, full) {
  const browser = await chromium.launch();
  try {
    await steps(browser, [width, height], out, full);
  } finally {
    await browser.close();
  }
}

async function steps(browser, [width, height], out, full) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", locale: "en-US", timezoneId: "America/New_York" });
  await context.route((url) => !url.href.startsWith(ORIGIN), (route) => route.abort());
  const page = await context.newPage();
  await page.route("**/api/events?*", (route) => route.fulfill({ json: { events: [] } }));
  await page.route("**/api/resolve-save", (route) => {
    const { text = "" } = route.request().postDataJSON() || {};
    const hit = /Primanti Bros/.exec(text);
    route.fulfill({ json: hit
      ? { status: "resolved", candidates: [{ name: hit[0], venue: "", city: "Pittsburgh", kind: "restaurant", eventDate: "", expiresAt: "", confidence: 0.9, evidence: hit[0] }] }
      : { status: "unresolved", candidates: [] } });
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  out.push(`# Viewport ${width}x${height}`);
  let shot = 0;
  const record = async (step) => {
    await page.waitForTimeout(250);
    const s = await page.evaluate(snapshot);
    out.push(`## ${step}`, `hash: ${s.hash}`, `headings: ${s.headings.join(" | ")}`, `notices: ${s.notices.join(" | ")}`,
      `sheet: ${s.sheet.join(" | ")}`, `map canvas: ${s.mapCanvas}`, `count: ${s.count}`,
      `buttons: ${s.buttons.join(" | ")}`, `links: ${s.links.join(" | ")}`, "");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `e2e-${width}-${String(++shot).padStart(2, "0")}-${step.replace(/\W+/g, "-")}.png`) });
  };
  const go = (name) => page.evaluate((name) => { location.hash = name; }, name);
  const button = (name, exact = true) => page.getByRole("button", { name, exact });
  // Saved, Journal and Settings are reached from You.
  const inside = async (name) => { await go("you"); await page.locator(".you-more button", { hasText: name }).click(); await page.locator(".page-title", { hasText: name }).waitFor(); };
  const beenCount = async () => { await page.locator(".list-city b").waitFor(); return parseInt(await page.locator(".list-city b").innerText(), 10); };
  const line = (name) => page.locator(".lines li", { hasText: name });
  const band = (text) => page.locator(".home-band", { hasText: text }).waitFor();

  // Load: the map, with one place to go next in the band.
  await page.goto(ORIGIN + "/");
  await band("Next:");
  await record("map");

  if (!full) {
    await page.locator(".home-list").click();
    await line("Primanti").waitFor();
    await record("list");
    await go("you");
    await page.locator(".you-more").waitFor();
    await record("you");
    for (const name of ["Saved", "Journal", "Settings"]) { await inside(name); await record(name.toLowerCase()); }
    out.push(`page errors: ${errors.length ? errors.join(" | ") : "none"}`, "");
    check(!errors.length, `page errors: ${errors.join(" | ")}`);
    return;
  }

  // The list before: nothing done.
  await page.locator(".home-list").click();
  const before = await beenCount();
  check(before === 0, `list starts at ${before}`);

  // 1. Paste a caption in Saved; the resolver finds the place.
  await inside("Saved");
  await button("Save a place").click();
  await page.locator("#pile-add-input").fill(CAPTION);
  await record("save a place");
  await page.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".pile-cand-name").waitFor();
  await record("is this the place");
  check(/^primanti/i.test(await page.locator(".pile-cand-name").innerText()), "first candidate is not Primanti");

  // 2. Yes: the save is placed, and opens that place's page.
  await button("Yes, this is it").click();
  await page.locator(".pile-row", { hasText: "Primanti" }).waitFor();
  await record("saved with its place");
  await page.locator(".pile-row button", { hasText: "Primanti" }).first().click();
  await page.locator(".place-saved").waitFor();
  await record("place saved");
  await page.locator(".place-back").click();
  await page.locator(".place").waitFor({ state: "detached" });

  // 3. The List says so; from its page, find it on the Map.
  await go("list");
  await line("Primanti").waitFor();
  check(/saved/i.test(await line("Primanti").innerText()), "the list does not show the save");
  await record("list with a save");
  await line("Primanti").locator("button").click();
  await button("Show on map").click();
  await band("Saved");
  await record("map with it picked");

  // 4. It is one of tonight's three.
  await button("Tonight").click();
  await page.locator(".tn-pick", { hasText: "Primanti" }).waitFor();
  await record("tonight");
  await page.locator(".tn-pick", { hasText: "Primanti" }).click();
  await button("Go tonight").click();
  await page.locator(".tn .is-open").getByRole("button", { name: /I went/ }).waitFor();
  await record("on tonight's plan");

  // 5. I went: how it was, where it ranks, keep it.
  await page.locator(".tn .is-open").getByRole("button", { name: /I went/ }).click();
  await page.locator(".went").waitFor();
  await page.getByRole("radio", { name: "Loved it" }).click();
  await record("how was it");
  await page.locator(".went").getByRole("button", { name: "Keep it 1st" }).click();
  await page.locator(".went").waitFor({ state: "detached" });
  await band("Been, 1st");
  await record("been");

  // 6. The list counts up.
  await go("list");
  check((await beenCount()) === before + 1, "list count did not go up");
  check(/been/i.test(await line("Primanti").innerText()), "the list does not show the visit");
  await record("list after");

  // 7. Reload: all still there, and ranked on You.
  await page.reload();
  check((await beenCount()) === before + 1, "list count lost on reload");
  await go("you");
  await page.locator(".line-numbered", { hasText: "Primanti" }).waitFor();
  await record("you after reload");
  await inside("Journal");
  await page.locator(".entry", { hasText: "Primanti" }).click();
  await page.locator(".memory").waitFor();
  check(/loved it/i.test(await page.locator(".memory").innerText()), "verdict lost on reload");
  await record("visit after reload");
  await inside("Saved");
  check(!(await page.locator(".pile-row", { hasText: "Primanti" }).count()), "done place still under Saved");
  await record("saved after reload");
  await inside("Settings");
  await record("settings");

  out.push(`page errors: ${errors.length ? errors.join(" | ") : "none"}`, "");
  check(!errors.length, `page errors: ${errors.join(" | ")}`);
}

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = spawn(join(ROOT, "node_modules", ".bin", "vite"), ["preview", "--outDir", process.env.E2E_DIST || "dist", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
const out = [];
let failed = false;
try {
  await waitForServer(server);
  const { chromium } = await loadPlaywright();
  // Side by side, each with its own transcript, printed in order.
  const parts = [[], []];
  const results = await Promise.allSettled([run(chromium, [390, 844], parts[0], true), run(chromium, [1440, 1000], parts[1], false)]);
  out.push(...parts[0], ...parts[1]);
  const broken = results.find((result) => result.status === "rejected");
  if (broken) throw broken.reason;
} catch (error) {
  failed = true;
  out.push(`FAILED: ${error.message.split("\n")[0]}`);
} finally {
  server.kill();
}
process.stdout.write(out.join("\n") + "\n");
process.exitCode = failed ? 1 : 0;
