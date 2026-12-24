// Whole-loop smoke test. Drives the app the way a person would and prints a
// deterministic transcript of what they see. Run from the repo root after
// `npm run build`:
//   npx -y -p playwright@1.64.1 node test/e2e/core-flow.mjs > transcript.txt
// E2E_SHOTS=output/wave2 also writes a screenshot per step.
//
// It serves dist/ (or E2E_DIST) with `vite preview` on port 4401 (or E2E_PORT), uses a fresh
// browser profile per viewport and blocks every non-local request. The two
// API routes are stubbed so the run needs no keys and no network, and the rest
// answer that they are down:
//   /api/resolve-save  answers with one candidate taken from the caption
//   /api/events        answers with no events
//
// The loop at 390x844: paste a caption in Saved -> "Is this the place?" ->
// Yes -> it is saved on the List and on the Map's card -> in Tonight's three ->
// Go tonight -> Not tonight -> Undo -> I went -> how was it -> Save as #1 -> the
// card says so -> List and You count up -> reload: all kept.
//
// Then at both sizes: Back closes the city panel -> three visits typed by the
// names the list has count on the list, each asked which was liked more -> Back closes the question over an open
// visit, then the visit -> a backup, Delete everything and adding it back keep the
// ranking -> Cologne is found and opens -> three of its places ticked off at
// once are visits from some time ago, two of them to put in order -> You shows
// one city's ranking alone and sends it as a link, which pasted into Saved opens
// as that list, over its own city, and is never looked up; cut short, it says
// so; with another list to and fro, each opens, one of its places outlasts a
// reload, and the way back is to the city chosen before them all -> a visit
// begun far down the list ends there again -> a place saved in Pittsburgh is
// under that city on Saved and opens it again -> another city chosen with
// Tonight open, or just before it is opened, is the one the map goes to. A part of town's heading leads to
// the map with that part on it, and all but the last place in it ticked off, the
// next visit there says it is done, and the list then folds it away.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pack } from "../../src/friends/link.js";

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
  for (let i = 0; i < 3000; i++) { // Minutes, when the computer is busy.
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
    count: pick(".home-city small, .list-progress b").join(" | "),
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
  // No share sheet, so the link is copied, and here into the page itself.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.copied = text; } } });
  });
  const page = await context.newPage();
  await page.route("**/api/**", (route) => route.fulfill({ status: 503, json: {} }));
  await page.route("**/api/events?*", (route) => route.fulfill({ json: { events: [] } }));
  const lookedUp = [];
  await page.route("**/api/resolve-save", (route) => {
    const { text = "" } = route.request().postDataJSON() || {};
    lookedUp.push(route.request().postData());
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
    await page.waitForTimeout(450); // until what was closed has slid off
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
  const beenCount = async () => { await page.locator(".list-progress b").waitFor(); return Number(/(\d+) of \d+/.exec(await page.locator(".list-progress b").innerText())[1]); };
  const card = (name) => page.locator(".spot", { hasText: name });
  const dock = (text) => page.locator(".dock, .place:not([inert])", { hasText: text }).waitFor();

  // What both sizes do last.
  async function both() {
    const layer = async (selector, open) => { await page.locator(selector).waitFor({ state: open ? "visible" : "detached" }); };
    // Closed, and its step in the history given up, which comes a moment later;
    // the app's own buttons wait for that before they go anywhere.
    const closed = async (selector) => { await layer(selector, false); await page.waitForFunction(() => !history.state?.layer); };
    const at = async (hash) => { await page.waitForTimeout(300); const now = new URL(page.url()).hash; check(now === hash, `on ${now || "(none)"}, not ${hash}`); };
    const ranking = () => page.locator(".you-group .row").allInnerTexts().then((lines) => lines.map((text) => text.replace(/\s+/g, " ").trim()).join(" | "));

    // Back closes the city panel and nothing else.
    await go("list"); await go("map"); await page.locator(".home-city").click();
    await layer(".city-panel", true);
    await page.goBack();
    await layer(".city-panel", false);
    await at("#map");
    await record("back closes the city panel");

    // A name typed by hand that the list has is offered, and then counts there.
    await go("list");
    const was = await beenCount();
    //   say: the answer to "Which did you like more?", when it is asked
    const typed = async (name, say, moves = 0) => {
      await inside("Journal");
      await button("Add a visit").click();
      await page.getByLabel("Name of the place").fill(name.toLowerCase());
      await page.locator(".went").getByRole("button", { name: `Use ${name}` }).click();
      await page.getByRole("button", { name: "Loved it", exact: true }).click();
      if (say) { await page.locator(".went .versus").waitFor(); await record(`which was better than ${name}`); await button(say).click(); }
      await page.locator(".went .is-slot").waitFor();
      if (say) await page.waitForTimeout(500); // what an answer brings up hears nothing at first
      for (let i = 0; i < moves; i++) await button("Move up").click();
      await page.waitForTimeout(300);
      await record(`typed ${name}`);
      await page.locator(".went button[type=submit]:visible").last().click();
      await layer(".went", false);
      await at("#journal");
    };
    await typed("Heinz Hall");
    await typed("PNC Park", "I liked PNC Park more");
    await typed("National Aviary", "Too close to call", 1);
    await go("list");
    check((await beenCount()) === was + 3, "typed names did not count on the list");
    await go("you");
    await page.locator(".you-group .row", { hasText: /National Aviary.*Pittsburgh/s }).waitFor();
    const before = await ranking();
    await record("you with three typed");

    // Back from a visit: the question over it, the visit, the Journal.
    await inside("Journal");
    await page.locator(".entry", { hasText: "PNC Park" }).click();
    await layer(".memory", true);
    await button("Delete").click();
    await layer(".confirm", true);
    await page.goBack();
    await layer(".confirm", false);
    check(await page.locator(".memory").count(), "Back closed the visit with the question");
    await page.goBack();
    await layer(".memory", false);
    await at("#journal");
    await record("back closes the visit");
    await page.goBack();
    await at("#you");

    // A backup, everything deleted, the backup added again: the same ranking.
    const folder = mkdtempSync(join(tmpdir(), "boredone-e2e-")), file = join(folder, "backup.json");
    try {
      await inside("Settings");
      const [saved] = await Promise.all([page.waitForEvent("download"), button("Save a backup").click()]);
      await saved.saveAs(file);
      await button("Delete everything").click();
      await page.locator(".confirm").getByRole("button", { name: "Delete", exact: true }).click();
      await page.locator(".settings-here", { hasText: "Nothing kept yet" }).waitFor();
      await go("you");
      check(!(await ranking()), "the ranking outlived Delete everything");
      await inside("Settings");
      await page.locator(".choose input").setInputFiles(file);
      await page.locator(".import-sheet").getByRole("button", { name: "Add", exact: true }).click();
      await closed(".import-sheet");
    } finally { rmSync(folder, { recursive: true, force: true }); }
    await go("you");
    await page.locator(".you-group .row", { hasText: /National Aviary.*Pittsburgh/s }).waitFor();
    const after = await ranking();
    check(after === before, `ranking was ${before}, is ${after}`);
    await page.reload();
    await page.locator(".you-group .row", { hasText: /National Aviary.*Pittsburgh/s }).waitFor();
    const kept = await ranking();
    check(kept === before, `after a reload the ranking was ${kept}, not ${before}`);
    await record("you after the backup");

    // One to keep in Pittsburgh, for when another city is open.
    await go("list");
    await card("Fort Pitt Block House").click();
    await page.locator(".place .actions").getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".place .actions").getByRole("button", { name: "Saved", exact: true }).waitFor();

    // A slip in a city's name gets a suggestion.
    await go("map");
    await page.locator(".home-city").click();
    await page.locator(".city-field").fill("Bozemen");
    await page.locator(".city-none", { hasText: "Did you mean Bozeman?" }).waitFor();
    await page.goBack();
    await closed(".city-panel");

    // Cologne, by its English name, first and with its list.
    await page.locator(".home-city").click();
    await page.locator(".city-field").fill("Cologne");
    const first = page.locator(".city-panel section", { hasText: "Cities" }).locator("button").first();
    await first.filter({ hasText: "Cologne" }).waitFor();
    check(/germany/i.test(await first.innerText()), `first for Cologne: ${await first.innerText()}`);
    await record("searching Cologne");
    await first.click();
    await closed(".city-panel");
    await go("list");
    await page.locator(".list-progress b", { hasText: /^Been to 0 of \d+/ }).waitFor();
    check(/cologne/i.test(await page.locator(".page-title").innerText()), "Cologne did not open");
    await record("the Cologne list");

    // Where you have been before: ticked off in one pass, then put in order.
    await button("Tick them off").click();
    for (const i of [0, 1, 2]) await page.locator(".been-row").nth(i).click();
    await record("three ticked");
    await button("Done, 3 places").click();
    for (const i of [0, 1]) await page.locator(".been-verdicts li").nth(i).getByRole("button", { name: "Loved it" }).click();
    await page.locator(".been").getByRole("button", { name: "Save", exact: true }).click();
    await layer(".been", false);
    check((await beenCount()) === 3, "the ticks did not count");
    await record("the list after the ticks");
    await inside("Journal");
    await page.locator(".group-title", { hasText: /^Some time ago/ }).waitFor();
    check(!/1900/.test(await page.locator("body").innerText()), "1900 shows in the Journal");
    await go("you");
    // Each is asked about until it has a spot, a few questions at most.
    await button("Sort them").click();
    await page.locator(".sort .versus").waitFor();
    let asked = 0;
    for (; asked < 12 && await page.locator(".sort .versus").count(); asked++) {
      await page.locator(".sort .versus-card").first().click();
      await page.waitForTimeout(700); // the answer is held a moment, and the next pair hears nothing at first
    }
    await layer(".sort", false);
    check(asked >= 2, `two places took ${asked} questions`);
    check(!(await page.locator(".sort-row").count()), "still something to put in order");
    await record("you after the ticks");

    // One city's ranking, from 1 again, and off to a friend.
    await button("Pittsburgh").click();
    const alone = await page.locator(".you-group .row").allInnerTexts();
    check(alone.length >= 3 && alone.every((text) => /Pittsburgh/.test(text)) && alone.filter((text) => /^1\s/.test(text)).length === await page.locator(".you-group").count(), `Pittsburgh alone: ${alone.join(" | ")}`);
    await button("Send to a friend").click();
    await page.getByLabel("Your name, if you like").fill("Zack");
    await record("sending Pittsburgh");
    await button("Copy link").click();
    await button("Copied").waitFor();
    const link = await page.evaluate(() => window.copied);
    check(link.startsWith(`${ORIGIN}/#with/1.`), `the link is ${link}`);
    await page.goBack();
    await closed(".send");
    await at("#you");
    // Pasted under Saved, it is the list, with its own city behind it.
    await inside("Saved");
    await button("Save a place").click();
    await page.locator("#pile-add-input").fill(`Zack's Pittsburgh, 3 places ${link}`);
    await page.locator(".sheet").getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".page-with .page-title", { hasText: "Zack's Pittsburgh" }).waitFor();
    await page.locator(".with-both", { hasText: `You have both been to all ${alone.length}` }).waitFor();
    await page.locator(".home-city", { hasText: "Pittsburgh" }).waitFor();
    check(!lookedUp.some((body) => /#with/.test(body)), "the friend's link was looked up");
    await record("a friend's list");
    await page.locator(".page-with .row-button", { hasText: "Heinz Hall" }).click();
    await page.locator(".place h1", { hasText: "Heinz Hall" }).waitFor();
    await page.goBack();
    await layer(".place", false);
    await at(new URL(link).hash);
    // Cut short it says so, and the address stays.
    await go(new URL(link).hash.slice(1, -9));
    await page.locator(".page-with", { hasText: "This link is incomplete" }).waitFor();
    await at(new URL(link).hash.slice(0, -9));
    await record("a link cut short");
    // Another list in the same tab, to and fro: each opens every time.
    const lisbon = `#with/${await pack({ list: "lisbon", by: "", rows: [{ tier: 5, name: "Nowhere Bar", kind: "bar", lat: 38.7101, lng: -9.1402 }] })}`;
    for (let i = 0; i < 6; i++) for (const [hash, title] of [[lisbon, "A friend's Lisbon"], [new URL(link).hash, "Zack's Pittsburgh"]]) {
      await go(hash.slice(1));
      await page.locator(".page-with .page-title", { hasText: title }).waitFor();
    }
    await page.goBack();
    // A place that is only in the link is still there after a reload, and so is the list.
    await page.locator(".page-with .row-button", { hasText: "Nowhere Bar" }).click();
    await page.locator(".place h1", { hasText: "Nowhere Bar" }).waitFor();
    await page.reload();
    await page.locator(".place h1", { hasText: "Nowhere Bar" }).waitFor();
    await page.goBack();
    await page.locator(".page-with .page-title", { hasText: "A friend's Lisbon" }).waitFor();
    await record("another friend's list");
    await button("Back to Cologne").click();
    await page.locator(".home-city", { hasText: "Cologne" }).waitFor();
    await at("#map");

    // Begun far down the list, a visit ends there, and the row says so.
    await go("list");
    const row = page.locator(".page-list .spot").nth(12), down = () => page.locator(".page-list .panel-scroll").evaluate((el) => Math.round(el.scrollTop));
    await row.scrollIntoViewIfNeeded();
    const there = await down();
    check(there > 200, `the list did not scroll: ${there}`);
    await row.click();
    await page.locator(".place .btn-main").click();
    await button("Just save it").click();
    await layer(".went", false);
    await layer(".place", false);
    await at("#list");
    check(Math.abs((await down()) - there) < 3, `the list was at ${there}, is at ${await down()}`);
    check(/been/i.test(await row.innerText()), "the row does not show the visit");
    await record("back where it began");

    // The one saved in Pittsburgh stands under it, and leads back there.
    await inside("Saved");
    await page.locator(".page-pile .group-title", { hasText: /^Pittsburgh$/ }).waitFor();
    await record("saved in another city");
    await page.locator(".pile-row button", { hasText: "Fort Pitt Block House" }).click();
    await page.locator(".place-more button", { hasText: "Show on map" }).filter({ hasText: "Pittsburgh" }).click();
    await dock("Fort Pitt Block House");
    await page.locator(".home-city", { hasText: "Pittsburgh" }).waitFor();
    await record("back on the Pittsburgh map");

    // Another city chosen while Tonight is open: the map goes there too, so one
    // of that city's places is under a finger somewhere in the middle of it.
    const switchTo = async (name, ms = 3500) => { // 3.5 s is the flight there
      await page.locator(".home-city").click();
      await page.locator(".city-field").fill(name);
      await page.locator(".city-panel section", { hasText: "Cities" }).locator("button", { hasText: name }).first().click();
      await closed(".city-panel");
      await page.locator(".home-city", { hasText: name }).waitFor();
      await page.waitForTimeout(ms);
    };
    const underFinger = async () => {
      const place = page.locator(".place:not([inert])");
      for (let y = 200; y < 640; y += 40) for (const x of [0.5, 0.35, 0.65]) {
        await page.mouse.click(width >= 900 ? 444 + (width - 444) * x : width * x, y);
        await page.waitForTimeout(100);
        if (await place.count()) return true;
      }
      return false;
    };
    for (const name of ["Columbus", "Pittsburgh", "Columbus", "Pittsburgh"]) {
      await button("Tonight").click();
      await page.locator(".tn-pick").first().waitFor();
      await page.waitForTimeout(600);
      await switchTo(name);
      check(!(await page.locator(".tn").count()), "Tonight stayed open in another city");
      check(await underFinger(), `the map did not go to ${name}`);
      await page.keyboard.press("Escape");
      await layer(".place", false);
    }
    await record("another city with Tonight open");
    // Tonight pressed while the map is still on its way there, then closed.
    for (const [name, ms] of [["Cleveland", 400], ["Cincinnati", 700], ["Pittsburgh", 400]]) {
      await switchTo(name, ms);
      await button("Tonight").click();
      await page.locator(".tn-pick").first().waitFor();
      await page.waitForTimeout(1500);
      await button("Tonight").click();
      await page.waitForTimeout(1500);
      check(await underFinger(), `closing Tonight took the map away from ${name}`);
      await page.keyboard.press("Escape");
      await layer(".place", false);
    }
    await record("Tonight on the way to another city");

    // One part of town: from its heading to the map, and back to them all.
    await go("list");
    const heading = page.locator(".page-list .group-title button").first(), part = (await heading.locator("span").innerText()).trim();
    const size = Number(/(\d+)$/.exec((await heading.locator("small").innerText()).trim())[1]);
    await heading.click();
    await page.locator(".home-part", { hasText: part }).waitFor();
    await at("#map");
    await record("one part of town on the map");
    await page.locator(".home-part").press("Enter");
    await layer(".home-part", false);
    check(await page.evaluate(() => document.activeElement.matches(".home-city")), "the chip took the focus with it");

    // Finish it: all but one ticked off, then the last by a visit.
    await go("list");
    await button("Tick off others you have been to").click();
    const rows = page.locator(".been section", { has: page.locator("h2", { hasText: part }) }).first().locator(".been-row");
    let left = "";
    for (let i = 0; i < size; i++) {
      if (await rows.nth(i).isDisabled()) continue;
      if (!left) { left = (await rows.nth(i).locator(".row-title").innerText()).trim(); continue; }
      await rows.nth(i).click();
    }
    check(left, `nothing left in ${part}`);
    await page.locator(".been .panel-foot button").click();
    await button("Skip").click();
    await layer(".been", false);
    await card(left).first().click();
    await page.locator(".place .btn-main").click();
    await button("Just save it").click();
    await layer(".went", false);
    await page.locator(".toast", { hasText: `That is all ${size} in` }).waitFor();
    await at("#list");
    check(await card(left).first().isVisible(), "the part folded while it was being read");
    await record("a part of town finished");
    const order = (from) => page.locator(`${from} h2`).evaluateAll((all) => all.map((h) => (h.querySelector("span") || h.firstChild).textContent).join(" | "));
    const inList = await order(".page-list section");
    await button("Tick off others you have been to").click();
    await layer(".been", true);
    check((await order(".been section")) === inList, `ticking off goes ${await order(".been section")}, the list ${inList}`);
    await page.locator(".been").getByRole("button", { name: "Close", exact: true }).click();
    await layer(".been", false);
    await go("map"); await go("list");
    const fold = page.locator(".page-list .group-title button[aria-expanded]", { hasText: part });
    await fold.filter({ hasText: `All ${size}` }).waitFor();
    check(!(await card(left).count()), "the finished part is not folded");
    await fold.click();
    await card(left).first().waitFor();
    await record("the finished part opened");

    out.push(`page errors: ${errors.length ? errors.join(" | ") : "none"}`, "");
    check(!errors.length, `page errors: ${errors.join(" | ")}`);
  }

  // Load: the map, with one place to go next on its card.
  await page.goto(ORIGIN + "/");
  await dock("Up next");
  await record("map");

  if (!full) {
    await page.locator(".home-list").click();
    await card("Primanti").waitFor();
    await record("list");
    await go("you");
    await page.locator(".you-more").waitFor();
    await record("you");
    for (const name of ["Saved", "Journal", "Settings"]) { await inside(name); await record(name.toLowerCase()); }
    await both();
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
  // Scrolled past its name, the bar at the top says it.
  await page.locator(".place .panel-scroll").evaluate((el) => { el.scrollTop = 400; });
  await page.locator(".is-solid .place-bar-name", { hasText: "Primanti" }).waitFor();
  await page.locator(".place .page-back").click();
  // What slides off is a picture: nobody can press it or hear it, and it goes.
  check(await page.evaluate(() => [...document.querySelectorAll(".is-leaving")].every((el) => el.inert && el.ariaHidden === "true")), "a page on its way out can still be pressed");
  await page.locator(".place").waitFor({ state: "detached" });

  // One pressed while another still goes wins, and nothing is left behind.
  await page.evaluate(async () => {
    const press = async (selector) => { document.querySelector(selector).click(); await new Promise((done) => setTimeout(done, 60)); };
    for (let i = 0; i < 5; i++) { await press(".home-list"); await press(".page-close:not([inert] *)"); }
    await press(".top-you");
  });
  await page.waitForTimeout(600);
  check(await page.locator(".panel").count() === 1 && await page.locator(".page-you").count() === 1, "pages pressed quickly do not end on the last one");

  // Everything beside the list: more places, a kind at a time, by name.
  await go("list");
  await button("Everything", false).click();
  const every = Number((await page.locator(".list-view small").innerText()).replace(/\D/g, ""));
  check(every > 500, `only ${every} places in Everything`);
  await page.locator(".every-kinds button", { hasText: "Food" }).click();
  await page.waitForTimeout(300);
  check(await page.locator(".every .spot").count() === 40, "Food does not start with 40 rows");
  await page.locator(".every .spot").last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  check(await page.locator(".every .spot").count() > 40, "no more rows at the end of the list");
  // By what a place is, not only by its name.
  await page.locator(".every .city-field").fill("viewpoints");
  await page.locator(".every .spot-facts", { hasText: "Viewpoint" }).first().waitFor();
  await page.locator(".every .city-field").fill("mattress");
  await page.locator(".every .spot", { hasText: "Mattress Factory" }).waitFor();
  await record("everything, searched");
  await page.locator(".every .spot", { hasText: "Mattress Factory" }).click();
  await page.locator(".place h1", { hasText: "Mattress Factory" }).waitFor();
  // Somewhere near, in its place; Back is the list again, not the first one.
  await page.locator(".near button").first().click();
  await page.waitForTimeout(300);
  check(!/Mattress/.test(await page.locator(".place h1").innerText()), "Nearby did not open the next place");
  await page.goBack();
  await page.locator(".place").waitFor({ state: "detached" });
  await page.locator(".every").waitFor();
  await button("The 50").click();

  // 3. The List says so; from its page, find it on the Map.
  await go("list");
  await card("Primanti").waitFor();
  check(/saved/i.test(await card("Primanti").innerText()), "the list does not show the save");
  await record("list with a save");
  await card("Primanti").click();
  await page.waitForTimeout(450); // until it covers the list
  await button("Show on map", false).click();
  await page.locator(".place.is-peek").waitFor();
  // The page itself is lowered; the list it covered is not seen again.
  check(await page.locator(".is-leaving").count() === 0, "something slides off as a place is lowered to the map");
  await dock("Saved");
  await record("map with it picked");
  // It stands low; pulled up it is the whole page, and Back lowers it again.
  await page.locator(".place.is-peek h1").click();
  await page.locator(".place:not(.is-peek) .place-more").waitFor();
  await record("pulled up");
  await page.goBack();
  await page.locator(".place.is-peek").waitFor();

  // 4. It is one of tonight's three.
  await button("Tonight").click();
  await page.locator(".tn-pick", { hasText: "Primanti" }).waitFor();
  await record("tonight");
  await page.locator(".tn-pick", { hasText: "Primanti" }).click();
  await button("Go tonight").click();
  // Once it is the plan, the way there is the main button.
  await page.locator(".tn .is-open .btn-main", { hasText: /^Directions$/ }).waitFor();
  await record("on tonight's plan");
  // "Not tonight" takes it off, also for a second look; Undo puts it back.
  await page.locator(".tn .is-open").getByRole("button", { name: "Not tonight" }).click();
  await page.locator(".tn-pick", { hasText: "Primanti" }).waitFor({ state: "detached" });
  check(await page.locator(".tn-pick").count() === 3, "nothing took the spot of the one refused");
  await record("not tonight");
  await button("Undo").click();
  await page.locator(".tn-pick", { hasText: /Primanti/ }).filter({ hasText: "On tonight's plan" }).waitFor();
  await page.locator(".tn-pick", { hasText: "Primanti" }).click();

  // 5. I went: how it was, where it ranks, keep it.
  await page.locator(".tn .is-open").getByRole("button", { name: /I went/ }).click();
  await page.locator(".went").waitFor();
  await page.getByRole("button", { name: "Loved it", exact: true }).click();
  await record("how was it");
  await page.locator(".went").getByRole("button", { name: "Save as #1" }).click();
  await page.locator(".went").waitFor({ state: "detached" });
  await dock("Been · #1 in food and drink");
  await record("been");

  // 6. The list counts up.
  await go("list");
  check((await beenCount()) === before + 1, "list count did not go up");
  check(/been/i.test(await card("Primanti").innerText()), "the list does not show the visit");
  await record("list after");

  // 7. Reload: all still there, and ranked on You.
  await page.reload();
  check((await beenCount()) === before + 1, "list count lost on reload");
  await go("you");
  await page.locator(".you-group .row", { hasText: "Primanti" }).waitFor();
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
  await both();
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
  out.push(`FAILED: ${error.message.split("\n").slice(0, 4).join(" ")}`);
} finally {
  server.kill();
}
process.stdout.write(out.join("\n") + "\n");
process.exitCode = failed ? 1 : 0;
