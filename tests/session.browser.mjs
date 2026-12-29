import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const { chromium } = createRequire(import.meta.url)("playwright");
// Use the disposable PR #8 server described in FC-IR-06.md. Block all non-fixture traffic.
const origin = "https://localhost:19456";
const api = "https://localhost:19457";
const profile = api + "/api/custom_auth/profile/";
const guest = [
  {
    product_id: "guest",
    title: "Гостевая корзина",
    size: "M",
    price: 310,
    image: "fixture",
  },
];

test(
  "confirmed logout, two tabs and session isolation over loopback HTTPS",
  { timeout: 35000 },
  async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    ctx.setDefaultTimeout(7500);
    const p = await ctx.newPage(),
      tab = await ctx.newPage();
    const writes = [];
    let failure = "deny",
      boot = 0,
      invalid = false,
      orderWrites = 0;
    await ctx.route("**/*", route => {
      const r = route.request(),
        u = new URL(r.url());
      if (u.origin === origin) return route.continue();
      if (u.origin !== api) return route.abort();
      if (r.method() === "OPTIONS") return route.continue();
      if (u.pathname.endsWith("/csrf/")) boot++;
      if (u.pathname.includes("/orders/")) {
        orderWrites++;
        return route.abort();
      }
      if (u.pathname.endsWith("/logout/")) {
        const h = r.headers();
        if (
          r.method() !== "POST" ||
          u.search ||
          r.postData() ||
          !h["x-csrftoken"]
        )
          invalid = true;
        writes.push(boot);
        const headers = {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
        };
        if (failure === "deny")
          return route.fulfill({ headers, status: 403, json: {} });
        if (failure === "bad")
          return route.fulfill({
            headers,
            status: 200,
            json: { status: "failed" },
          });
        if (failure === "accepted")
          return route.fulfill({
            headers,
            status: 202,
            json: { status: "ok" },
          });
        if (failure === "lost") return route.abort();
      }
      return route.continue();
    });
    async function register(n, name) {
      await p.goto(origin + "/auth");
      await p.getByPlaceholder("Имя").fill(name);
      await p
        .getByPlaceholder("Номер телефона")
        .pressSequentially("900000000" + n);
      await p.locator("form .border-brown.cursor-pointer").first().click();
      await p.locator('form button[type="submit"]').click();
      await p
        .locator('input[maxlength="1"]')
        .first()
        .pressSequentially("123456");
      await p.getByText(name, { exact: true }).first().waitFor();
    }
    await register(1, "Анна");
    assert.equal(await p.evaluate(() => document.cookie), "");
    const copy = await browser.newContext({ ignoreHTTPSErrors: true });
    await copy.addCookies(
      (await ctx.cookies()).filter(c => c.name === "user_id")
    );
    assert.equal((await copy.request.get(profile)).status(), 200);
    await p.evaluate(
      async item => {
        const { csrfToken } = await (
          await fetch("https://localhost:19457/api/custom_auth/csrf/", {
            credentials: "include",
          })
        ).json();
        const res = await fetch("https://localhost:19457/api/cart/item/", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": csrfToken,
          },
          body: JSON.stringify(item),
        });
        if (!res.ok) throw Error("fixture item");
      },
      { ...guest[0], product_id: "A", title: "Товар Анны", image: "fixture" }
    );
    await tab.goto(origin + "/cart");
    await tab.getByText("Товар Анны", { exact: false }).first().waitFor();
    await tab.reload();
    await tab.getByText("Товар Анны", { exact: false }).first().waitFor();
    await p.evaluate(items => {
      localStorage.cart = JSON.stringify(items);
      sessionStorage.from_yookassa_ok = "1";
    }, guest);
    for (const mode of ["deny", "bad", "accepted", "lost"]) {
      failure = mode;
      await p
        .getByRole("button", { name: /^Выйти$|^Повторить выход$/ })
        .click();
      await p
        .getByText(/Не удалось подтвердить выход/)
        .first()
        .waitFor();
      assert.equal(p.url(), origin + "/profile");
      assert.equal(
        await p.getByText("Анна", { exact: true }).first().isVisible(),
        true
      );
      assert.deepEqual(
        await p.evaluate(() => JSON.parse(localStorage.cart)),
        guest
      );
      assert.equal(
        await tab.getByText("Товар Анны", { exact: false }).first().isVisible(),
        true
      );
    }
    failure = "";
    await p.getByRole("button", { name: "Повторить выход" }).click();
    await p.getByPlaceholder("Имя").waitFor();
    await tab.getByText("Гостевая корзина", { exact: false }).first().waitFor();
    assert.equal(
      await tab.getByText("Товар Анны", { exact: false }).count(),
      0
    );
    assert.equal(
      await p.evaluate(() => sessionStorage.from_yookassa_ok),
      undefined
    );
    assert.deepEqual(
      await p.evaluate(() => JSON.parse(localStorage.cart)),
      guest
    );
    assert.equal((await copy.request.get(profile)).status(), 403);
    for (const path of ["/api/orders/1/", "/api/orders/1/check-payment/"]) {
      assert.equal((await copy.request.get(api + path)).status(), 403);
    }
    assert.equal((await copy.request.get(api + "/api/cart/")).status(), 403);
    assert.equal(writes.length, 5);
    assert.equal(new Set(writes).size, 5);
    assert.equal(invalid, false);
    await register(2, "Борис");
    await tab.waitForFunction(
      () => !JSON.parse(localStorage.cart || "[]").length
    );
    await tab.evaluate(() => window.dispatchEvent(new Event("focus")));
    await tab.getByText("Гостевая корзина", { exact: false }).first().waitFor();
    assert.equal(
      await tab.getByText("Товар Анны", { exact: false }).count(),
      0
    );
    await tab.reload();
    await tab.getByText("Гостевая корзина", { exact: false }).first().waitFor();
    assert.equal(orderWrites, 0);
    await copy.close();
  }
);

for (const scenario of [
  "missed notifications, guarded writes and out-of-order reads",
  "late basket write after an unannounced switch",
]) {
  test(scenario, { timeout: 20000 }, async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    ctx.setDefaultTimeout(7500);
    const page = await ctx.newPage();
    let owner = "A",
      writes = 0,
      hold = false,
      csrfSwitch = false;
    const pending = Promise.withResolvers(),
      release = Promise.withResolvers();
    await page.route("**/*", async route => {
      const r = route.request(),
        u = new URL(r.url());
      if (u.origin === origin) return route.continue();
      if (u.origin !== api) return route.abort();
      const headers = {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-csrftoken",
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
      };
      const reply = (json, status = 200) =>
        route.fulfill({ headers, status, json });
      if (r.method() === "OPTIONS") return reply({});
      if (r.method() !== "GET") {
        writes++;
        if (scenario.startsWith("late")) {
          assert.equal(r.method(), "DELETE");
          assert.equal(owner, "A");
          pending.resolve();
          await release.promise;
          return reply({ status: "ok" });
        }
      }
      if (u.pathname.endsWith("/profile/"))
        return reply({ phone: "fixture" + owner, name: owner });
      if (u.pathname.endsWith("/csrf/")) {
        if (csrfSwitch) owner = "B";
        return reply({ csrfToken: "fixture" });
      }
      if (u.pathname.endsWith("/cart/")) {
        const who = owner;
        if (hold) {
          hold = false;
          pending.resolve();
          await release.promise;
        }
        return reply({
          items: [{ ...guest[0], title: "Fixture" + who, product_id: who }],
        });
      }
      return reply({ data: [], categories: [] });
    });
    await page.goto(origin + "/cart");
    const item = n => page.getByText("Fixture" + n, { exact: false }).first();
    const focus = () =>
      page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await item("A").waitFor();
    csrfSwitch = scenario.startsWith("missed");
    await page
      .locator('div[class~="max-desktop:hidden"]')
      .last()
      .evaluate(el => el.click());
    if (!csrfSwitch) {
      await pending.promise;
      owner = "B";
      await focus();
      await item("A").waitFor({ state: "hidden" });
      release.resolve();
      await item("B").waitFor();
      assert.equal(writes, 1);
      assert.equal(await item("A").count(), 0);
      return;
    }
    await item("B").waitFor();
    assert.equal(writes, 0);
    assert.equal(await item("A").count(), 0);
    owner = "A";
    await focus();
    await item("A").waitFor();
    hold = true;
    await focus();
    await pending.promise;
    assert.equal(await item("A").isVisible(), false);
    owner = "B";
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true })
      )
    );
    await item("B").waitFor();
    release.resolve();
    await page.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true))
          )
        )
    );
    assert.equal(await item("A").count(), 0);
    assert.equal(writes, 0);
  });
}

test(
  "delayed logout never clears early or replaces a newer principal",
  { timeout: 35000 },
  async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    ctx.setDefaultTimeout(7500);
    const p = await ctx.newPage();
    let active = "A",
      attempts = 0;
    const arrived = Promise.withResolvers(),
      release = Promise.withResolvers(),
      finished = Promise.withResolvers();
    await ctx.route("**/*", async route => {
      const r = route.request(),
        u = new URL(r.url());
      if (u.origin === origin) return route.continue();
      if (u.origin !== api) return route.abort();
      const headers = {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-csrftoken",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      };
      const reply = (json, status = 200) =>
        route.fulfill({ headers, status, json });
      if (r.method() === "OPTIONS") return reply({});
      if (u.pathname.endsWith("/profile/"))
        return reply({ phone: "fixture" + active, name: "Customer" + active });
      if (u.pathname.endsWith("/cart/"))
        return reply({ items: [{ ...guest[0], title: "Fixture" + active }] });
      if (u.pathname.endsWith("/csrf/")) return reply({ csrfToken: "fixture" });
      if (u.pathname.endsWith("/logout/")) {
        attempts++;
        arrived.resolve();
        await release.promise;
        await reply({ status: "ok" });
        finished.resolve();
        return;
      }
      return reply({ categories: [], data: [] });
    });
    await p.goto(origin + "/profile");
    const button = p.getByRole("button", { name: "Выйти" });
    await button.waitFor();
    await p.evaluate(items => {
      localStorage.cart = JSON.stringify(items);
      sessionStorage.from_yookassa_ok = "1";
    }, guest);
    await button.click();
    await arrived.promise;
    const busy = p.getByRole("button", { name: "Выходим…" });
    assert(await busy.isDisabled());
    await busy.evaluate(el => el.click());
    assert(await p.getByText("CustomerA", { exact: true }).isVisible());
    assert.equal(await p.evaluate(() => sessionStorage.from_yookassa_ok), "1");
    assert.equal(attempts, 1);
    active = "B";
    await p.evaluate(() =>
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "fc:account-change",
          newValue: "fixture",
        })
      )
    );
    release.resolve();
    await finished.promise;
    await p.getByText("CustomerB", { exact: true }).waitFor();
    assert.equal(await p.getByText("CustomerA", { exact: true }).count(), 0);
    assert.deepEqual(
      await p.evaluate(() => JSON.parse(localStorage.cart)),
      guest
    );
    assert.equal(attempts, 1);
  }
);
