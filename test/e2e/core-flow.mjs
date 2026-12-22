// Whole-loop smoke test. Drives the app the way a person would and prints a
// deterministic transcript of what they see. Run from the repo root after
// `npm run build`:
//   npx -y -p playwright@1.64.1 node test/e2e/core-flow.mjs > transcript.txt
// E2E_SHOTS=output/wave2 also writes a screenshot per step.
//
// It serves dist/ with `vite preview` on port 4401 (or E2E_PORT), uses a fresh
// browser profile per viewport and blocks every non-local request. The two
// API routes are stubbed so the run needs no keys and no network:
//   /api/resolve-save  answers with one candidate taken from the caption
//   /api/events        answers with no events
//
// The loop at 390x844: paste a caption in Saved -> "Is this the place?" ->
// Yes -> its stamp is saved on the List and shown on the Map -> in Tonight's
// three -> Go tonight -> I went -> How was it -> the stamp lands with a score
// -> List and Passport count up -> reload: all kept.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PORT = Number(process.env.E2E_PORT) || 4401;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = process.env.E2E_SHOTS ? join(ROOT, process.env.E2E_SHOTS) : "";
const CAPTION = "Best sandwich in the city, Primanti Bros before the game";
const PLACE = "Primanti Bros.";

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
    count: pick(".map-count, .album-head h1").join(" | "),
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
  const tab = (name) => page.locator(`a.tab[href="#${name}"]`).click();
  // Saved, Journal and Settings are pages inside the Passport.
  const inside = async (name) => { await tab("passport"); await page.locator(".passport").waitFor(); await page.locator(".passport-links .row", { hasText: name }).click(); };
  const stampCount = async () => Number((await page.locator(".album-done").innerText()).replace(/\D/g, ""));
  const stamp = (name) => page.locator(".stamp-grid button", { hasText: name });

  // Load: the map, nothing selected, the city count.
  await page.goto(ORIGIN + "/");
  await page.locator(".map-count").waitFor();
  await record("map");
  check(!(await page.locator(".place-sheet").count()), "map opened with a place selected");

  if (!full) {
    await tab("list");
    await page.locator(".stamp-grid").waitFor();
    await record("list");
    await tab("passport");
    await page.locator(".passport-card").waitFor();
    await record("passport");
    await inside("Saved");
    await page.locator(".page-title").waitFor();
    await record("saved");
    await inside("Journal");
    await page.getByRole("heading", { name: "Journal" }).waitFor();
    await record("journal");
    out.push(`page errors: ${errors.length ? errors.join(" | ") : "none"}`, "");
    check(!errors.length, `page errors: ${errors.join(" | ")}`);
    return;
  }

  // The list before: nothing done.
  await tab("list");
  await page.locator(".stamp-grid").waitFor();
  const before = await stampCount();
  check(before === 0, `list starts at ${before}`);

  // 1. Paste a caption in Saved; the resolver finds the place.
  await inside("Saved");
  await page.getByRole("button", { name: "Save a place" }).click();
  await page.locator("#pile-add-input").fill(CAPTION);
  await record("pile add");
  await page.locator(".pile-add").getByRole("button", { name: "Save" }).click();
  await page.locator(".pile-confirm").waitFor();
  await record("is this the place");
  check((await page.locator(".pile-cand-name").innerText()).startsWith("Primanti"), "first candidate is not Primanti");

  // 2. Yes: the save is placed.
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await page.locator(".pile-confirm").waitFor({ state: "detached" });
  await page.locator(".pile-row", { hasText: "Primanti" }).waitFor();
  await record("pile placed");
  const placeName = (await page.locator(".pile-row-title").first().innerText()).trim();

  // 3. Its stamp on the List says so; from there, find it on the Map.
  await tab("list");
  await stamp("Primanti").waitFor();
  check(/saved/.test(await stamp("Primanti").getAttribute("aria-label")), "the stamp does not show the save");
  await record("list with a save");
  await stamp("Primanti").click();
  await page.locator(".stamp-sheet").waitFor();
  await record("stamp");
  await page.getByRole("button", { name: "Show on map" }).click();

  // 4. The Map's place sheet.
  await page.locator(".place-sheet").waitFor();
  await record("map place sheet");
  check(/Saved/.test(await page.locator(".place-sheet").innerText()), "map sheet does not show the save");
  await page.keyboard.press("Escape");
  await page.locator(".place-sheet").waitFor({ state: "detached" });

  // 5. It is one of tonight's three (the round Tonight button opens them).
  await page.getByRole("button", { name: "Tonight", exact: true }).click();
  await page.locator(".tn").waitFor();
  await page.locator(".tn-dock-row", { hasText: placeName }).waitFor();
  await record("tonight");
  await page.locator(".tn-dock-row", { hasText: placeName }).click();
  await page.locator(".tn-pick-open").waitFor();

  // 6. Go tonight, then Done.
  await page.locator(".tn-pick-open").getByRole("button", { name: "Go tonight" }).click();
  await page.locator(".tn-pick-open", { hasText: "On tonight's plan" }).waitFor();
  await record("on tonight's plan");
  await page.locator(".tn-pick-open").getByRole("button", { name: "Done" }).click();
  await page.locator(".outing-sheet").waitFor();
  await page.getByRole("radio", { name: "Loved it" }).click();
  await record("how was it");
  await page.locator(".outing-sheet").getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".outing-sheet").waitFor({ state: "detached" });

  // 7. The stamp lands, then its score.
  await page.locator(".after-sheet .stamp.is-done").waitFor();
  await record("stamp lands");
  await page.getByRole("button", { name: "See your score", exact: true }).click();
  await page.locator(".after-score").waitFor();
  await record("score");
  await page.locator(".after-sheet").getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".after-sheet").waitFor({ state: "detached" });

  // 8. The list counts up and the stamp is filled.
  await tab("list");
  await page.locator(".stamp-grid").waitFor();
  check((await stampCount()) === before + 1, "list count did not go up");
  check(/stamped/.test(await stamp("Primanti").getAttribute("aria-label")), "the stamp is not filled");
  await record("list after");

  // 9. Reload: all still there, and ranked in the Passport.
  await page.reload();
  await page.locator(".stamp-grid").waitFor();
  check((await stampCount()) === before + 1, "list count lost on reload");
  await tab("passport");
  await page.locator(".ranks .row", { hasText: "Primanti" }).waitFor();
  await record("passport after reload");
  await inside("Journal");
  await page.locator(".entry", { hasText: placeName }).waitFor();
  await page.locator(".entry", { hasText: placeName }).click();
  await page.locator("#memory-heading").waitFor();
  check(/Loved it/.test(await page.locator(".memory").innerText()), "verdict lost on reload");
  await record("memory after reload");
  await inside("Saved");
  await page.locator(".page-title").waitFor();
  check(!(await page.locator(".pile-row", { hasText: placeName }).count()), "done place still under Saved");
  await record("pile after reload");

  // 10. Settings.
  await tab("passport");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  await record("settings");

  out.push(`page errors: ${errors.length ? errors.join(" | ") : "none"}`, "");
  check(!errors.length, `page errors: ${errors.join(" | ")}`);
}

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = spawn(join(ROOT, "node_modules", ".bin", "vite"), ["preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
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
