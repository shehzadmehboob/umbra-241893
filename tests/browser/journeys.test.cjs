const test = require("node:test"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const h = require("../harness.cjs");
let db, east, west, browser;
const problems = [];
test.before(async () => {
  db = await h.database();
  h.migrate(db.url);
  const RELEASE = "browser-" + h.key();
  [east, west] = await Promise.all([
    h.serve(db.url, "east", { RELEASE }),
    h.serve(db.url, "west", { RELEASE }),
  ]);
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
  });
});
test.after(async () => {
  await browser?.close();
  await Promise.all([east?.stop(), west?.stop()]);
  await db?.drop();
});
async function operator(role, path, server = east, size = [1366, 768]) {
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    timezoneId: role === "observer" ? "Pacific/Auckland" : "Asia/Karachi",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => problems.push(role + ": " + e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(server.base + path);
  await enter(page, role);
  return page;
}
async function enter(page, role) {
  await page.getByRole("radio", { name: new RegExp(role, "i") }).check();
  await page.getByLabel("Password").fill(role + "-local");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator(".where").waitFor();
}
const version = (page, n) =>
  page
    .locator(".where")
    .getByText("version " + n, { exact: true })
    .waitFor();
const choose = async (page, sites) => {
  for (const s of sites)
    await page.getByRole("checkbox", { name: s, exact: true }).check();
};
async function report(page, station, kind, start, end) {
  await page.locator("button.site", { hasText: station }).click();
  await page.locator(`input[value=${kind}]`).check();
  if (kind === "HIT")
    for (const [name, v] of [
      ["Vanished at", start],
      ["Returned at", end],
    ]) {
      const sign = page.getByRole("button", { name: new RegExp(name) });
      const minus = (await sign.innerText()) !== "+";
      if (minus !== v < 0) await sign.click();
      await page
        .getByLabel(name + ", local milliseconds")
        .fill(String(Math.abs(v)));
    }
  await page.getByRole("button", { name: /^Send revision/ }).click();
}

test("journey 1: Meridian, three consoles, two replicas", async () => {
  const path = "/c/meridian-ui/";
  const observer = await operator(
    "observer",
    path + "observe",
    west,
    [390, 844],
  );
  const director = await operator("director", path + "plan");
  const analyst = await operator("analyst", path + "reconstruct", west);
  await observer.getByText("has not locked a network yet").waitFor();
  await choose(director, ["Bannu", "Dadu", "Gul", "Jhelum", "Kaghan"]);
  await director.getByText("Previewing an unsaved selection").waitFor();
  await director.getByRole("button", { name: "Save plan" }).click();
  await version(director, 1);
  await director.getByRole("button", { name: "Lock network" }).click();
  // The observer's older view catches up by itself, well within ten seconds.
  const t = performance.now();
  await observer.getByText("0 of 5 have reported").waitFor();
  assert.ok(performance.now() - t < 10000);
  await report(observer, "Bannu", "MISS");
  await version(observer, 3);
  await report(observer, "Dadu", "HIT", -1490, 10);
  await version(observer, 4);
  await version(analyst, 4);
  await analyst
    .getByRole("heading", { name: /is supported|Inconclusive/ })
    .waitFor();
  await report(observer, "Gul", "CLOUD");
  await version(observer, 5);
  await report(observer, "Jhelum", "HIT", -140, 1340);
  await version(observer, 6);
  await report(observer, "Kaghan", "MISS");
  await version(observer, 7);
  await observer.getByText("Every station has reported").waitFor();
  await report(observer, "Gul", "HIT", -1325, 1175);
  await version(observer, 8);
  await director.getByRole("link", { name: "Observe" }).click();
  await director.getByRole("button", { name: "Seal campaign" }).click();
  await version(director, 9);
  await version(analyst, 9);
  await analyst.getByRole("heading", { name: "H4 is supported" }).waitFor();
  await analyst
    .getByRole("row", { name: /Gul/ })
    .getByRole("button", { name: "Remove" })
    .click();
  await analyst.getByText("Temporary comparison").waitFor();
  await analyst.getByRole("link", { name: "Open publication" }).click();
  await analyst.getByText("not a measured size").waitFor();
});
test("journey 2: a lost reply is recovered without a second record", async () => {
  const base = "/c/lost-reply/";
  const director = await operator("director", base + "plan");
  await choose(director, ["Dadu", "Gul"]);
  await director.getByRole("button", { name: "Save plan" }).click();
  await version(director, 1);
  await director.getByRole("button", { name: "Lock network" }).click();
  await version(director, 2);
  const page = await operator("observer", base + "observe", east, [390, 844]);
  // Drafts survive a refresh before anything is sent.
  await page.locator("input[value=HIT]").check();
  await page.getByLabel("Vanished at, local milliseconds").fill("1490");
  await page.reload();
  assert.equal(
    await page.getByLabel("Vanished at, local milliseconds").inputValue(),
    "1490",
  );
  // The server commits, but the answer never arrives.
  await page.route("**/api/night/lost-reply", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await report(page, "Gul", "CLOUD");
  await page.getByText("Unconfirmed: report Gul").waitFor();
  await page.unroute("**/api/night/lost-reply");
  await page.reload();
  await page.getByText("Unconfirmed: report Gul").waitFor();
  await page.getByRole("button", { name: "Send again" }).click();
  await page.getByText("Accepted as version 3").waitFor();
  const t = await h.tokens(west.base);
  const ev = await h.call(west.base, "api/night/lost-reply/events", t.analyst);
  assert.equal(ev.data.filter((e) => e.command.action === "report").length, 1);
});
test("journey 3: a shared historical link survives sign-in and live updates", async () => {
  const director = await operator("director", "/c/history/plan");
  await choose(director, ["Dadu"]);
  await director.getByRole("button", { name: "Save plan" }).click();
  await version(director, 1);
  const analyst = await operator("analyst", "/c/history/reconstruct?at=1");
  assert.match(analyst.url(), /history\/reconstruct\?at=1$/);
  await analyst.getByText("Historical view. Live is at version 1").waitFor();
  await director.getByRole("button", { name: "Lock network" }).click();
  await version(director, 2);
  await analyst.getByText("Live is at version 2").waitFor();
  await version(analyst, 1);
  await analyst.getByRole("button", { name: "Return to live" }).click();
  await version(analyst, 2);
});
test("journey 4: phone width, keyboard access and expiry", async () => {
  const page = await operator("analyst", "/c/history/plan", east, [390, 844]);
  for (const view of ["Plan", "Observe", "Reconstruct"]) {
    await page.getByRole("link", { name: view, exact: true }).click();
    await page.waitForTimeout(400);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.ok(over <= 0, `${view} overflows by ${over}px at 390px`);
  }
  await page.getByRole("link", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: /^Gul, x/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Gul" }).waitFor();
  await page.evaluate(() => sessionStorage.setItem("token", "expired.token.x"));
  await page.getByText("Sign in again to carry on").waitFor();
  assert.match(page.url(), /history\/plan$/);
  await enter(page, "analyst");
  await page.getByRole("heading", { name: "Stations" }).waitFor();
});
test("journey 5: the publication prints whole, without controls", async () => {
  const page = await operator("analyst", "/c/meridian-ui/publication");
  await page.getByText("not a measured size").waitFor();
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 690, height: 980 });
  assert.equal(await page.locator("header").isVisible(), false);
  assert.equal(
    await page.getByRole("button", { name: "Print" }).isVisible(),
    false,
  );
  const box = await page.locator(".chords svg").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 690, "the chart is cut off");
  await page.getByText(/^Campaign meridian-ui, version 9\. Release/).waitFor();
});
test("no page raised a script error", () => assert.deepEqual(problems, []));
