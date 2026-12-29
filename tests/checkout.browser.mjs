import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const { chromium } = createRequire(import.meta.url)("playwright");
const site = "http://127.0.0.1:17866";
const cart = [
  {
    title: "Тестовый букет",
    product_id: "123",
    size: "M",
    price: 1234,
    image: "",
  },
];

test("guest cart persists and checkout stays closed", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  let posts = 0;
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === site) return route.continue();
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.includes("/orders/")) {
      posts++;
      return route.fulfill({
        status: 503,
        json: { error: "pricing_unavailable" },
      });
    }
    if (url.pathname.endsWith("/profile/"))
      return route.fulfill({ status: 403, json: {} });
    return route.fulfill({ json: { categories: [], data: [] } });
  });
  await page.addInitScript(items => {
    if (!sessionStorage.seeded) {
      localStorage.cart = JSON.stringify(items);
      sessionStorage.seeded = "1";
    }
  }, cart);
  async function check() {
    const button = page.getByRole("button", { name: "Оформить заказ" });
    await button.waitFor({ timeout: 8000 });
    assert(await button.isDisabled());
    await page
      .getByText(/Оформление заказов временно недоступно/)
      .first()
      .waitFor();
    await button.evaluate(el => {
      el.click();
      el.click();
    });
    await page.keyboard.press("Enter");
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.cart)),
      cart
    );
    assert.equal(posts, 0);
  }
  await page.goto(site + "/cart");
  await check();
  await page.reload();
  await check();
  await page.goto(site + "/cart/order");
  for (const name of ["Самовывоз", "Доставка"]) {
    const tab = page.getByRole("tab", { name });
    await tab.click({ timeout: 6000 });
    await check();
    assert.equal(await tab.getAttribute("aria-selected"), "true");
    assert.equal(page.url(), site + "/cart/order");
  }
  await page.reload();
  await check();
});

for (const mode of ["login", "register"]) {
  test("cookie session " + mode + " and expiry", async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    let active = false;
    let nonce = 0;
    let invalid = false;
    const writes = [];
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === site) return route.continue();
      if (url.hostname !== "127.0.0.1") return route.abort();
      const headers = {
        "Access-Control-Allow-Origin": site,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-csrftoken",
      };
      const reply = (json, status = 200) =>
        route.fulfill({ headers, json, status });
      if (req.method() === "OPTIONS") return reply({});
      const cookies = (await req.headerValue("cookie")) || "";
      if (url.search) invalid = true;
      if (url.pathname.endsWith("/csrf/")) {
        nonce++;
        headers["Set-Cookie"] =
          "csrftoken=fixture" + nonce + "; HttpOnly; Path=/";
        return reply({ csrfToken: "fixture" + nonce });
      }
      if (req.method() !== "GET") {
        writes.push(url.pathname);
        if (
          !cookies.includes("csrftoken=fixture" + nonce) ||
          req.headers()["x-csrftoken"] !== "fixture" + nonce
        ) {
          invalid = true;
          return reply({}, 403);
        }
        if (url.pathname.endsWith("/verify_" + mode + "/")) {
          if (!/^\d{6}$/.test(req.postDataJSON().code)) return reply({}, 400);
          headers["Set-Cookie"] =
            "user_id=fixture; HttpOnly; Secure; SameSite=Lax; Path=/";
          active = true;
        }
        return reply({ status: "ok" });
      }
      if (
        url.pathname.endsWith("/profile/") ||
        url.pathname.endsWith("/cart/")
      ) {
        if (!active || !cookies.includes("user_id=fixture"))
          return reply({}, 403);
        return reply({ name: "Тест", phone: "+70000000000", items: cart });
      }
      return reply({ categories: [], data: [] });
    });
    await page.goto(site + "/profile");
    await page.waitForURL(site + "/auth");
    if (mode === "login")
      await page.getByText("Вход", { exact: true }).first().click();
    else await page.getByPlaceholder("Имя").fill("Тест");
    await page
      .getByPlaceholder("Номер телефона")
      .pressSequentially("9000000000");
    await page.locator("form .border-brown.cursor-pointer").first().click();
    await page.locator('form button[type="submit"]').click();
    const digits = page.locator('input[maxlength="1"]');
    await digits.first().waitFor();
    assert.equal(await digits.count(), 6);
    await digits.first().pressSequentially("123456");
    await page.waitForURL(site + "/profile");
    await page.getByText("Тест", { exact: true }).first().waitFor();
    assert.equal(await page.evaluate(() => document.cookie), "");
    assert.equal(invalid, false);
    assert.deepEqual(writes, [
      "/api/custom_auth/send_sms/",
      "/api/custom_auth/verify_" + mode + "/",
    ]);
    await page.goto(site + "/cart");
    await page.getByText("Тестовый букет", { exact: false }).first().waitFor();
    active = false;
    await page.goto(site + "/profile");
    await page.waitForURL(site + "/auth");
  });
}
