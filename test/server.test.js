"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createApplication } = require("../backend/server");
const { createDatabase } = require("../database/database");

async function startApp(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "crunch-coop-"));
  const app = await createApplication({ dbPath: path.join(directory, "orders.sqlite") });
  await new Promise(resolve => app.server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const session = await fetch(`${base}/api/session`);
  const cookie = session.headers.get("set-cookie").split(";")[0];
  t.after(async () => {
    await app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return { app, base, cookie };
}

async function submitTestOrder(base, cookie) {
  return fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      mode: "delivery", name: "Test Customer", phone: "9876543210",
      address: "123 Example Street, Test City", pay: "cod", items: [
        { id: "c1", qty: 1, sel: [0], add: [] }
      ]
    })
  });
}

test("menu API returns the seeded menu", async t => {
  const { base } = await startApp(t);
  const response = await fetch(`${base}/api/menu`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.menu.length, 35);
  assert.equal(body.menu.filter(item => item.veg).length, 19);
  assert.equal(body.menu.filter(item => !item.veg).length, 16);
  assert.equal(body.menu.find(item => item.id === "c1").price, 299);
  assert.ok(body.menu.every(item => /^https:\/\/images\.unsplash\.com\//.test(item.image)));
  assert.ok(body.menu.some(item => item.id === "b5" && item.veg));
  assert.ok(body.menu.some(item => item.id === "b6" && !item.veg));
});

test("order API recalculates totals and persists orders per session", async t => {
  const { base, cookie } = await startApp(t);
  const response = await fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      mode: "delivery", name: "Test Customer", phone: "9876543210",
      address: "123 Example Street, Test City", pay: "cod", items: [
        { id: "c1", qty: 1, sel: [0], add: [], unitPrice: 1 }
      ]
    })
  });
  const created = await response.json();
  assert.equal(response.status, 201);
  assert.equal(created.order.total, 353);

  const historyResponse = await fetch(`${base}/api/orders`, { headers: { Cookie: cookie } });
  const history = await historyResponse.json();
  assert.equal(history.orders.length, 1);
  assert.equal(history.orders[0].id, created.order.id);
  assert.equal(history.orders[0].items[0].name, "Solo Crunch Combo");
});

test("order API rejects invalid products and missing customer sessions", async t => {
  const { base, cookie } = await startApp(t);
  const response = await fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      mode: "pickup", name: "Test Customer", phone: "9876543210",
      pay: "cod", items: [{ id: "not-a-menu-item", qty: 1, sel: [], add: [] }]
    })
  });
  assert.equal(response.status, 400);

  const unauthorized = await fetch(`${base}/api/orders`);
  assert.equal(unauthorized.status, 401);
});

test("online orders cannot be placed through the unpaid cash-on-delivery endpoint", async t => {
  const { base, cookie } = await startApp(t);
  const response = await fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      mode: "pickup", name: "Test Customer", phone: "9876543210",
      pay: "stripe", items: [{ id: "c1", qty: 1, sel: [0], add: [] }]
    })
  });
  assert.equal(response.status, 400);
  const history = await fetch(`${base}/api/orders`, { headers: { Cookie: cookie } });
  assert.deepEqual((await history.json()).orders, []);
});

test("health and payment configuration endpoints return deployment status", async t => {
  const { base } = await startApp(t);
  const health = await fetch(`${base}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const response = await fetch(`${base}/api/config`);
  const { payments } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payments.cod, true);
  assert.ok(["test", "live"].includes(payments.mode));
  assert.equal(typeof payments.razorpay, "boolean");
  assert.equal(typeof payments.stripe, "boolean");
});

test("runtime database setup requires Supabase PostgreSQL", async () => {
  const priorUrl = process.env.SUPABASE_DB_URL;
  delete process.env.SUPABASE_DB_URL;
  try {
    await assert.rejects(createDatabase(), /Set SUPABASE_DB_URL/);
  } finally {
    if (priorUrl === undefined) delete process.env.SUPABASE_DB_URL;
    else process.env.SUPABASE_DB_URL = priorUrl;
  }
});

test("static server does not expose database or project files", async t => {
  const { base } = await startApp(t);
  const page = await fetch(base);
  const styles = await fetch(`${base}/styles.css`);
  const menuData = await fetch(`${base}/menu-data.js`);
  const database = await fetch(`${base}/data/crunch-coop.sqlite`);
  const source = await fetch(`${base}/server.js`);
  assert.equal(page.status, 200);
  assert.equal(styles.status, 200);
  assert.equal(menuData.status, 200);
  assert.match(await menuData.text(), /Solo Crunch Combo/);
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(database.status, 404);
  assert.equal(source.status, 404);
});

test("accounts authenticate, retain guest orders, and isolate signed-in order history", async t => {
  const { base, cookie: guestCookie } = await startApp(t);
  const guestOrderResponse = await submitTestOrder(base, guestCookie);
  assert.equal(guestOrderResponse.status, 201);

  const registration = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: guestCookie },
    body: JSON.stringify({
      name: "Test Customer", email: "Test@Example.com", password: "correct-horse-battery"
    })
  });
  assert.equal(registration.status, 201);
  const accountCookie = registration.headers.get("set-cookie").split(";")[0];
  const accountOrderResponse = await submitTestOrder(base, accountCookie);
  assert.equal(accountOrderResponse.status, 201);
  const guestHistory = await fetch(`${base}/api/orders`, { headers: { Cookie: accountCookie } });
  assert.equal((await guestHistory.json()).orders.length, 2);

  const secondSession = await fetch(`${base}/api/session`);
  const secondGuestCookie = secondSession.headers.get("set-cookie").split(";")[0];
  const emptyHistory = await fetch(`${base}/api/orders`, { headers: { Cookie: secondGuestCookie } });
  assert.equal((await emptyHistory.json()).orders.length, 0);

  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: secondGuestCookie },
    body: JSON.stringify({ email: "test@example.com", password: "correct-horse-battery" })
  });
  assert.equal(login.status, 200);
  const loginCookie = login.headers.get("set-cookie").split(";")[0];
  const signedInHistory = await fetch(`${base}/api/orders`, { headers: { Cookie: loginCookie } });
  assert.equal((await signedInHistory.json()).orders.length, 2);

  const logout = await fetch(`${base}/api/auth/logout`, {
    method: "POST", headers: { Cookie: loginCookie }
  });
  assert.equal(logout.status, 200);
  const guestCookieAfterLogout = logout.headers.get("set-cookie").split(";")[0];
  const session = await fetch(`${base}/api/session`, { headers: { Cookie: guestCookieAfterLogout } });
  assert.equal((await session.json()).user, null);
  const signedOutHistory = await fetch(`${base}/api/orders`, { headers: { Cookie: guestCookieAfterLogout } });
  assert.equal((await signedOutHistory.json()).orders.length, 0);
});

test("account registration enforces password length and duplicate emails", async t => {
  const { base, cookie } = await startApp(t);
  const shortPassword = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Test Customer", email: "test@example.com", password: "short" })
  });
  assert.equal(shortPassword.status, 400);

  const account = { name: "Test Customer", email: "test@example.com", password: "long-enough-password" };
  const first = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(account)
  });
  assert.equal(first.status, 201);
  const duplicate = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(account)
  });
  assert.equal(duplicate.status, 409);
});
