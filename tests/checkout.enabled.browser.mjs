import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  chromium = undefined;
}
const site = process.env.FC_BROWSER_SITE || "http://127.0.0.1:17866";
const cart = [
  {
    title: "Тестовый букет",
    product_id: "123",
    size: "",
    price: 1234,
    image: "https://cdn.example.test/bouquet.jpg",
  },
];

async function openCheckout(t, responseForOrder) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests = [];
  let csrf = "test-csrf";
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === site) return route.continue();
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost")
      return route.fulfill({ status: 204 });
    const headers = {
      "Access-Control-Allow-Origin": site,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers":
        "content-type,x-csrftoken,idempotency-key",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    };
    const reply = (json, status = 200) =>
      route.fulfill({ headers, json, status });
    if (req.method() === "OPTIONS") return reply({});
    if (url.pathname.endsWith("/csrf/")) {
      csrf = "csrf-" + Math.random().toString(16).slice(2);
      headers["Set-Cookie"] = `csrftoken=${csrf}; Path=/`;
      return reply({ csrfToken: csrf });
    }
    if (url.pathname.endsWith("/profile/")) return reply({}, 403);
    if (url.pathname.endsWith("/orders/create/")) {
      const request = {
        key: req.headers()["idempotency-key"],
        body: req.postDataJSON(),
      };
      requests.push(request);
      assert.equal(req.headers()["x-csrftoken"], csrf);
      return responseForOrder(request, requests.length, route);
    }
    return reply({ categories: [], data: [] });
  });
  await page.addInitScript(items => {
    localStorage.cart = JSON.stringify(items);
  }, cart);
  await page.goto(site + "/cart/order");
  await page.getByRole("tab", { name: "Самовывоз" }).click();
  await page.getByPlaceholder("Имя", { exact: true }).fill("Тест Получатель");
  await page.getByPlaceholder("Номер телефона").fill("+7 (900) 000-00-00");
  await page.getByRole("button", { name: "Выберите дату" }).click();
  await page
    .locator('[role="gridcell"] button:not([disabled])')
    .first()
    .click();
  await page.getByRole("button", { name: "Выберите время" }).click();
  const timeChoice = page.getByRole("button", { name: /10:00 - 12:00/ });
  if (await timeChoice.count()) await timeChoice.first().click();
  else await page.locator('[role="option"]').first().click();
  return { page, requests };
}

const enabled = process.env.FC_CHECKOUT_BROWSER === "true";

test(
  "checkout retries keep UUID and payload through reload, then handle HTTP 200",
  {
    skip: !enabled || !chromium,
  },
  async t => {
    const { page, requests } = await openCheckout(
      t,
      async (_request, count, route) => {
        if (count === 1)
          return route.fulfill({
            status: 503,
            json: { error: "payment_creation_unconfirmed" },
          });
        return route.fulfill({
          status: 200,
          json: {
            order_id: 44,
            payment_id: "payment-44",
            payment_url: "https://yookassa.ru/checkout/payments/44",
            status: "pending",
            amount: "1234.00",
          },
        });
      }
    );
    await page.getByRole("button", { name: "Оформить заказ" }).click();
    await page.getByText(/Платёж пока не подтверждён/).waitFor();
    const first = requests[0];
    assert.match(first.key, /^[0-9a-f-]{36}$/i);
    assert.equal(first.body.cartItems[0].productId, "123");
    assert.equal(first.body.cartItems[0].size, "");
    assert.equal(first.body.cartItems[0].quantity, 1);
    assert.equal(first.body.deliveryType, "pickup");
    await page.reload();
    await page.getByRole("button", { name: "Продолжить оплату" }).waitFor();
    await page.getByRole("button", { name: "Продолжить оплату" }).dblclick();
    await page.waitForURL("https://yookassa.ru/checkout/payments/44");
    assert.equal(requests.length, 2);
    assert.equal(requests[1].key, first.key);
    assert.deepEqual(requests[1].body, first.body);
  }
);

test(
  "expired session, manual quotation, and unsafe redirect stay on checkout",
  {
    skip: !enabled || !chromium,
  },
  async t => {
    let mode = "expired";
    const { page, requests } = await openCheckout(
      t,
      (_request, _count, route) => {
        if (mode === "expired")
          return route.fulfill({
            status: 403,
            json: { error: "session_required" },
          });
        if (mode === "conflict")
          return route.fulfill({
            status: 409,
            json: { error: "idempotency_key_conflict" },
          });
        if (mode === "quotation")
          return route.fulfill({
            status: 409,
            json: { error: "manual_quotation_required" },
          });
        return route.fulfill({
          status: 201,
          json: {
            order_id: 45,
            payment_id: "payment-45",
            payment_url: "javascript:alert(1)",
            status: "pending",
            amount: "1234.00",
          },
        });
      }
    );
    const button = page.getByRole("button", { name: "Оформить заказ" });
    await button.dblclick();
    await page.getByText(/Сессия истекла/).waitFor();
    assert.equal(requests.length, 1);
    mode = "conflict";
    await page.getByRole("button", { name: "Продолжить оплату" }).click();
    await page.getByText(/связана с другой попыткой/).waitFor();
    assert.equal(requests[1].key, requests[0].key);
    mode = "quotation";
    await page.getByRole("button", { name: "Продолжить оплату" }).click();
    await page.getByText(/индивидуальная стоимость доставки/).waitFor();
    assert.equal(requests[2].key, requests[1].key);
    mode = "unsafe";
    await page.getByRole("button", { name: "Оформить заказ" }).click();
    await page.getByText(/ссылка не прошла проверку/).waitFor();
    assert.notEqual(requests[3].key, requests[2].key);
    assert.equal(new URL(page.url()).origin, site);
  }
);

test(
  "checkout-disabled 503 keeps the saved attempt for a later retry",
  { skip: !enabled || !chromium },
  async t => {
    const { page, requests } = await openCheckout(
      t,
      (_request, _count, route) =>
        route.fulfill({ status: 503, json: { error: "checkout_disabled" } })
    );
    await page.getByRole("button", { name: "Оформить заказ" }).click();
    await page.getByText(/Оформление заказов временно недоступно/).waitFor();
    const key = requests[0].key;
    await page.reload();
    await page.getByRole("button", { name: "Продолжить оплату" }).click();
    await page.getByText(/Оформление заказов временно недоступно/).waitFor();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].key, key);
    assert.deepEqual(requests[1].body, requests[0].body);
  }
);
