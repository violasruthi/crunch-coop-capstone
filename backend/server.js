"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const DATA = require("../shared/menu-data");
const { createDatabase } = require("../database/database");

const PROMOS = DATA.promos;
const MAX_BODY_BYTES = 64 * 1024;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DUMMY_SALT = "7cc0246afbe2a971f60ad9ee6bf3d99e";
const PUBLIC_FILES = new Set(["index.html", "styles.css", "app.js", "menu-data.js"]);
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function validationError(message, fields) {
  const error = new Error(message);
  error.statusCode = 400;
  error.fields = fields || {};
  return error;
}

async function calculateOrder(input, db) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Order details are required.");
  }
  const fields = {};
  const mode = input.mode;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const pay = input.pay;
  const note = typeof input.note === "string" ? input.note.trim() : "";

  if (mode !== "delivery" && mode !== "pickup") fields.mode = "Choose delivery or pickup.";
  if (name.length < 2 || name.length > 100) fields.name = "Enter your name.";
  if (!/^[6-9]\d{9}$/.test(phone)) fields.phone = "Enter a valid 10-digit mobile number.";
  if (mode === "delivery" && (address.length < 10 || address.length > 500)) {
    fields.address = "Enter a delivery address between 10 and 500 characters.";
  }
  if (!["cod", "razorpay", "stripe"].includes(pay)) fields.pay = "Choose a supported payment method.";
  if (note.length > 500) fields.note = "The kitchen note must be 500 characters or fewer.";
  if (Object.keys(fields).length) throw validationError("Please check the checkout details.", fields);
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30) {
    throw validationError("Add between 1 and 30 items to your order.");
  }

  const items = [];
  let subtotal = 0;
  for (const line of input.items) {
    if (!line || typeof line !== "object" || !Number.isInteger(line.qty) || line.qty < 1 || line.qty > 20) {
      throw validationError("Each item quantity must be between 1 and 20.");
    }
    const row = await db.get("SELECT data_json FROM menu WHERE id = ?", [line.id]);
    if (!row) throw validationError("The menu has changed. Refresh and try again.");
    const item = JSON.parse(row.data_json);
    const selected = line.sel;
    const addons = line.add;
    if (!Array.isArray(selected) || selected.length !== (item.o || []).length ||
        !selected.every((choice, index) => Number.isInteger(choice) && choice >= 0 && choice < item.o[index].c.length)) {
      throw validationError("An item option is invalid. Refresh the menu and try again.");
    }
    if (!Array.isArray(addons) || new Set(addons).size !== addons.length ||
        !addons.every(index => Number.isInteger(index) && index >= 0 && index < (item.a || []).length)) {
      throw validationError("An item extra is invalid. Refresh the menu and try again.");
    }
    let unitPrice = item.price;
    selected.forEach((choice, index) => { unitPrice += item.o[index].c[choice].p; });
    addons.forEach(index => { unitPrice += item.a[index].p; });
    subtotal += unitPrice * line.qty;
    items.push({ id: item.id, name: item.name, qty: line.qty, sel: selected, add: addons, unitPrice });
  }

  let discount = 0;
  let freeShipping = false;
  const promoCode = input.promo ? String(input.promo).trim().toUpperCase() : "";
  const promo = Object.prototype.hasOwnProperty.call(PROMOS, promoCode) ? PROMOS[promoCode] : null;
  if (promoCode && !promo) throw validationError("That promo code is invalid.");
  if (promo && subtotal >= promo.min) {
    if (promo.kind === "percent") discount = Math.min(Math.round(subtotal * 0.1), 150);
    if (promo.kind === "fixed") discount = promo.amount;
    if (promo.kind === "shipping") freeShipping = true;
  }
  const shipping = mode === "delivery" && subtotal > 0 && subtotal < DATA.freeDeliveryAt && !freeShipping
    ? DATA.deliveryFee : 0;
  const tax = Math.round((subtotal - discount) * DATA.gst);
  return {
    mode, name, phone, address: mode === "delivery" ? address : "", pay,
    note, promo: promoCode || null, total: subtotal - discount + shipping + tax, items
  };
}

function readRawBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", chunk => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
      } else chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        const error = validationError("Request body is too large.");
        error.statusCode = 413;
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    request.on("error", reject);
  });
}

async function readBody(request) {
  const rawBody = await readRawBody(request);
  try {
    return JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw validationError("Request body must be valid JSON.");
  }
}

function sendJson(response, statusCode, value, headers) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  response.end(JSON.stringify(value));
}

function cookieValue(request) {
  const cookies = (request.headers.cookie || "").split(";").map(value => value.trim());
  const cookie = cookies.find(value => value.startsWith("cc_session="));
  return cookie ? cookie.slice("cc_session=".length) : null;
}

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function findSession(request, db) {
  const token = cookieValue(request);
  if (!token || !/^[0-9a-f]{64}$/i.test(token)) return null;
  const tokenHash = hashSessionToken(token);
  const session = await db.get("SELECT * FROM sessions WHERE token_hash = ?", [tokenHash]);
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    await db.run("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  return session;
}

async function createSession(db, userId, guestId) {
  const token = crypto.randomBytes(32).toString("hex");
  const session = {
    token_hash: hashSessionToken(token),
    user_id: userId || null,
    guest_id: guestId || crypto.randomUUID(),
    expires_at: Date.now() + SESSION_TTL_MS
  };
  await db.run("INSERT INTO sessions (token_hash, user_id, guest_id, expires_at) VALUES (?, ?, ?, ?)",
    [session.token_hash, session.user_id, session.guest_id, session.expires_at]);
  return { token, session };
}

async function getOrCreateSession(request, db) {
  const existing = await findSession(request, db);
  if (existing) return { session: existing, token: null };
  const priorCookie = cookieValue(request);
  const legacyGuestId = priorCookie && /^[0-9a-f-]{36}$/i.test(priorCookie) ? priorCookie : null;
  const created = await createSession(db, null, legacyGuestId);
  return created;
}

async function rotateSession(db, oldSession, userId) {
  await db.run("DELETE FROM sessions WHERE token_hash = ?", [oldSession.token_hash]);
  return createSession(db, userId, oldSession.guest_id);
}

async function linkGuestOrders(db, guestId, userId) {
  await db.run("UPDATE orders SET customer_id = ? WHERE customer_id = ?",
    [`user:${userId}`, `guest:${guestId}`]);
}

function setSessionCookie(response, request, token) {
  const secure = request.socket.encrypted || request.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  response.setHeader("Set-Cookie",
    `cc_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`);
}

async function publicUser(db, userId) {
  if (!userId) return null;
  const user = await db.get("SELECT id, email, name FROM users WHERE id = ?", [userId]);
  return user ? { id: user.id, email: user.email, name: user.name } : null;
}

function passwordKey(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

function validEmail(value) {
  return typeof value === "string" && value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function paymentMode() {
  return process.env.PAYMENT_MODE || "test";
}

function paymentConfiguration() {
  const mode = paymentMode();
  const razorpayPrefix = mode === "live" ? "rzp_live_" : "rzp_test_";
  const stripePrefix = mode === "live" ? "sk_live_" : "sk_test_";
  return {
    cod: true,
    razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_KEY_ID.startsWith(razorpayPrefix)),
    stripe: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.startsWith(stripePrefix)),
    mode
  };
}

function requirePaymentProvider(provider) {
  const available = paymentConfiguration()[provider];
  if (!available) {
    const error = new Error(`${provider === "razorpay" ? "Razorpay" : "Stripe"} is not configured for ${paymentMode()} mode.`);
    error.statusCode = 503;
    throw error;
  }
}

function customerIdFor(session) {
  return session.user_id ? `user:${session.user_id}` : `guest:${session.guest_id}`;
}

function ownsAttempt(session, attempt) {
  return attempt.customer_id === customerIdFor(session) ||
    attempt.customer_id === `guest:${session.guest_id}`;
}

async function createPaymentAttempt(db, session, provider, order) {
  const reference = crypto.randomUUID();
  await db.run(`
    INSERT INTO payment_attempts (reference, customer_id, provider, payload_json, status, created_at)
    VALUES (?, ?, ?, ?, 'creating', ?)
  `, [reference, customerIdFor(session), provider, JSON.stringify(order), Date.now()]);
  return reference;
}

async function razorpayRequest(method, endpoint, payload) {
  const credentials = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  let response;
  try {
    response = await fetch(`https://api.razorpay.com/v1${endpoint}`, {
      method,
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(15_000),
      ...(payload ? { body: JSON.stringify(payload) } : {})
    });
  } catch (error) {
    console.error("Razorpay request failed:", error.message);
    const failure = new Error("Razorpay is unavailable. Try again or choose another payment method.");
    failure.statusCode = 502;
    throw failure;
  }
  let body;
  try {
    body = await response.json();
  } catch {
    const failure = new Error("The payment provider returned an invalid response.");
    failure.statusCode = 502;
    throw failure;
  }
  if (!response.ok) {
    console.error("Razorpay API returned status", response.status);
    const failure = new Error("Razorpay could not complete the payment request.");
    failure.statusCode = 502;
    throw failure;
  }
  return body;
}

async function createStripeSession(order, reference) {
  const Stripe = require("stripe");
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 15_000 });
  const baseUrl = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/+$/, "");
  const items = order.items.map(line => `${line.name} × ${line.qty}`).join(", ");
  try {
    return await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "inr",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "inr",
          unit_amount: order.total * 100,
          product_data: {
            name: "Crunch Coop order",
            description: items.slice(0, 500)
          }
        }
      }],
      client_reference_id: reference,
      metadata: { reference },
      success_url: `${baseUrl}/?payment=success&session_id={CHECKOUT_SESSION_ID}#orders`,
      cancel_url: `${baseUrl}/?payment=cancel#menu`
    });
  } catch (error) {
    console.error("Stripe Checkout session creation failed:", error.message);
    const failure = new Error("Stripe could not start checkout. Try again or choose another payment method.");
    failure.statusCode = 502;
    throw failure;
  }
}

function toClientOrder(row) {
  return {
    id: row.order_id,
    createdAt: Number(row.created_at),
    mode: row.mode,
    name: row.name,
    address: row.address,
    pay: row.pay,
    note: row.note,
    promo: row.promo,
    total: Number(row.total),
    items: JSON.parse(row.items_json)
  };
}

async function saveOrder(db, customerId, order, reference, paymentId) {
  const createdAt = Date.now();
  const id = reference ? `CC-${reference.toUpperCase()}` :
    `CC-${createdAt.toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  await db.run(`
    INSERT INTO orders (order_id, customer_id, created_at, mode, name, phone, address, pay, note, promo, total, items_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_id) DO NOTHING
  `, [id, customerId, createdAt, order.mode, order.name, order.phone, order.address,
    order.pay, order.note, order.promo, order.total, JSON.stringify(order.items)]);
  if (reference) {
    await db.run(`
      UPDATE payment_attempts SET status = 'paid', order_id = ?, payment_id = ?
      WHERE reference = ? AND status <> 'paid'
    `, [id, paymentId, reference]);
  }
  const row = await db.get("SELECT * FROM orders WHERE order_id = ?", [id]);
  return toClientOrder(row);
}

async function finishPayment(db, attempt, paymentId) {
  if (attempt.status === "paid" && attempt.order_id) {
    const existing = await db.get("SELECT * FROM orders WHERE order_id = ?", [attempt.order_id]);
    if (existing) return toClientOrder(existing);
  }
  if (attempt.status !== "creating" && attempt.status !== "pending") {
    const error = new Error("This payment attempt is no longer active.");
    error.statusCode = 409;
    throw error;
  }
  const order = JSON.parse(attempt.payload_json);
  return saveOrder(db, attempt.customer_id, order, attempt.reference, paymentId);
}

function secureEqualHex(actual, expected) {
  if (typeof actual !== "string" || !/^[0-9a-f]{64}$/i.test(actual)) return false;
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

async function verifyRazorpayPayment(db, attempt, paymentId, signature) {
  const providerOrderId = attempt.provider_session_id;
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${providerOrderId}|${paymentId}`).digest("hex");
  if (!secureEqualHex(signature, expected)) {
    const error = new Error("Razorpay payment signature is invalid.");
    error.statusCode = 400;
    throw error;
  }
  const payment = await razorpayRequest("GET", `/payments/${encodeURIComponent(paymentId)}`);
  if (payment.order_id !== providerOrderId || Number(payment.amount) !== JSON.parse(attempt.payload_json).total * 100 ||
      String(payment.currency).toUpperCase() !== "INR") {
    const error = new Error("Payment details do not match this order.");
    error.statusCode = 400;
    throw error;
  }
  if (payment.status === "authorized") {
    await razorpayRequest("POST", `/payments/${encodeURIComponent(paymentId)}/capture`, {
      amount: payment.amount,
      currency: payment.currency
    });
  } else if (payment.status !== "captured") {
    const error = new Error("Razorpay has not captured this payment.");
    error.statusCode = 409;
    throw error;
  }
  return finishPayment(db, attempt, paymentId);
}

async function verifiedStripeSession(sessionId, attempt) {
  const Stripe = require("stripe");
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 15_000 });
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const amount = JSON.parse(attempt.payload_json).total * 100;
  if (session.id !== attempt.provider_session_id || !session.metadata ||
      session.metadata.reference !== attempt.reference ||
      session.payment_status !== "paid" || Number(session.amount_total) !== amount ||
      String(session.currency).toLowerCase() !== "inr") {
    const error = new Error("Stripe payment details do not match this order.");
    error.statusCode = 409;
    throw error;
  }
  return session.payment_intent;
}

function staticFile(response, root, pathname, method) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "Invalid URL path." });
    return;
  }
  const relative = decoded === "/" ? "index.html" : decoded.slice(1);
  if (!PUBLIC_FILES.has(relative)) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  const sharedData = relative === "menu-data.js";
  const target = sharedData
    ? path.resolve(root, "..", "shared", "menu-data.js")
    : path.resolve(root, relative);
  const allowedRoot = sharedData ? path.resolve(root, "..", "shared") : root;
  if (target !== allowedRoot && !target.startsWith(allowedRoot + path.sep)) {
    sendJson(response, 403, { error: "Forbidden." });
    return;
  }
  let stats;
  try {
    stats = fs.statSync(target);
  } catch {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  if (!stats.isFile()) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  const contentType = MIME_TYPES[path.extname(target).toLowerCase()] || "application/octet-stream";
  response.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": relative === "index.html" ? "no-cache" : "public, max-age=300",
    "X-Content-Type-Options": "nosniff"
  });
  if (method === "HEAD") response.end();
  else fs.createReadStream(target).pipe(response);
}

async function createApplication(options = {}) {
  const root = path.resolve(options.staticRoot || path.join(__dirname, "..", "frontend"));
  if (process.env.NODE_ENV === "production" && !process.env.SUPABASE_DB_URL) {
    throw new Error("SUPABASE_DB_URL must be configured in production.");
  }
  if (!["test", "live"].includes(paymentMode())) throw new Error("PAYMENT_MODE must be test or live.");
  const db = await createDatabase({ dbPath: options.dbPath, root: path.resolve(__dirname, "..") });
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const secure = request.socket.encrypted || request.headers["x-forwarded-proto"] === "https";
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader("Content-Security-Policy",
      "default-src 'self'; img-src 'self' https://images.unsplash.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' https://checkout.razorpay.com; connect-src 'self' https://api.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; form-action 'self' https://checkout.stripe.com; base-uri 'self'; object-src 'none'; frame-ancestors 'none'");
    if (secure) response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    try {
      if (url.pathname === "/healthz" && request.method === "GET") {
        await db.get("SELECT 1 AS ok");
        return sendJson(response, 200, { ok: true });
      }
      if (url.pathname === "/api/webhooks/stripe" && request.method === "POST") {
        if (!paymentConfiguration().stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
          return sendJson(response, 503, { error: "Stripe webhooks are not configured." });
        }
        const signature = request.headers["stripe-signature"];
        if (!signature) return sendJson(response, 400, { error: "Missing Stripe signature." });
        const rawBody = await readRawBody(request);
        const Stripe = require("stripe");
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 15_000 });
        let event;
        try {
          event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
        } catch {
          return sendJson(response, 400, { error: "Invalid Stripe webhook signature." });
        }
        if (event.type === "checkout.session.completed") {
          const checkout = event.data.object;
          if (!checkout.metadata || typeof checkout.metadata.reference !== "string") {
            return sendJson(response, 400, { error: "Stripe event is missing its payment reference." });
          }
          const attempt = await db.get("SELECT * FROM payment_attempts WHERE reference = ? AND provider = 'stripe'",
            [checkout.metadata.reference]);
          if (!attempt || attempt.provider_session_id !== checkout.id) {
            return sendJson(response, 404, { error: "Payment attempt not found." });
          }
          const paymentId = await verifiedStripeSession(checkout.id, attempt);
          await finishPayment(db, attempt, paymentId);
        }
        return sendJson(response, 200, { received: true });
      }
      if (url.pathname === "/api/session" && request.method === "GET") {
        await db.run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
        const result = await getOrCreateSession(request, db);
        result.session.expires_at = Date.now() + SESSION_TTL_MS;
        await db.run("UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
          [result.session.expires_at, result.session.token_hash]);
        if (result.token) setSessionCookie(response, request, result.token);
        return sendJson(response, 200, { ok: true, user: await publicUser(db, result.session.user_id) });
      }
      if (url.pathname === "/api/auth/register" && request.method === "POST") {
        const input = await readBody(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw validationError("Account details are required.");
        }
        const name = typeof input.name === "string" ? input.name.trim() : "";
        const email = validEmail(input.email) ? input.email.trim().toLowerCase() : "";
        const password = typeof input.password === "string" ? input.password : "";
        const fields = {};
        if (name.length < 2 || name.length > 100) fields.name = "Enter a name between 2 and 100 characters.";
        if (!email) fields.email = "Enter a valid email address.";
        if (password.length < 10 || password.length > 128) fields.password = "Use a password between 10 and 128 characters.";
        if (Object.keys(fields).length) throw validationError("Please check your account details.", fields);
        const salt = crypto.randomBytes(16).toString("hex");
        const passwordHash = (await passwordKey(password, salt)).toString("hex");
        const userId = crypto.randomUUID();
        const inserted = await db.run(`
          INSERT INTO users (id, email, name, password_salt, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(email) DO NOTHING
        `, [userId, email, name, salt, passwordHash, Date.now()]);
        if (!inserted.changes) return sendJson(response, 409, { error: "An account with that email already exists." });
        const oldSession = (await getOrCreateSession(request, db)).session;
        await linkGuestOrders(db, oldSession.guest_id, userId);
        const rotated = await rotateSession(db, oldSession, userId);
        setSessionCookie(response, request, rotated.token);
        return sendJson(response, 201, { user: await publicUser(db, userId) });
      }
      if (url.pathname === "/api/auth/login" && request.method === "POST") {
        const input = await readBody(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw validationError("Email and password are required.");
        }
        if (!validEmail(input.email) || typeof input.password !== "string" || input.password.length > 128) {
          return sendJson(response, 400, { error: "Enter a valid email address and password." });
        }
        const email = input.email.trim().toLowerCase();
        const user = await db.get("SELECT * FROM users WHERE email = ?", [email]);
        const salt = user ? user.password_salt : DUMMY_SALT;
        const attemptedHash = await passwordKey(input.password, salt);
        const expectedHash = user ? Buffer.from(user.password_hash, "hex") : Buffer.alloc(64);
        const matches = crypto.timingSafeEqual(attemptedHash, expectedHash);
        if (!user || !matches) return sendJson(response, 401, { error: "Email or password is incorrect." });
        const oldSession = (await getOrCreateSession(request, db)).session;
        await linkGuestOrders(db, oldSession.guest_id, user.id);
        const rotated = await rotateSession(db, oldSession, user.id);
        setSessionCookie(response, request, rotated.token);
        return sendJson(response, 200, { user: await publicUser(db, user.id) });
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const oldSession = await findSession(request, db);
        if (!oldSession) return sendJson(response, 401, { error: "Your session has expired. Sign in again." });
        const rotated = await rotateSession(db, oldSession, null);
        setSessionCookie(response, request, rotated.token);
        return sendJson(response, 200, { user: null });
      }
      if (url.pathname === "/api/config" && request.method === "GET") {
        return sendJson(response, 200, { payments: paymentConfiguration() });
      }
      if (url.pathname === "/api/menu" && request.method === "GET") {
        const rows = await db.all("SELECT data_json FROM menu");
        const menu = rows.map(row => JSON.parse(row.data_json));
        const positions = new Map(DATA.menu.map((item, index) => [item.id, index]));
        menu.sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0));
        return sendJson(response, 200, { menu });
      }
      if (url.pathname === "/api/payments/razorpay/create" && request.method === "POST") {
        requirePaymentProvider("razorpay");
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Start a session before checkout." });
        const order = await calculateOrder(await readBody(request), db);
        if (order.pay !== "razorpay") throw validationError("Choose Razorpay at checkout.");
        const reference = await createPaymentAttempt(db, session, "razorpay", order);
        try {
          const providerOrder = await razorpayRequest("POST", "/orders", {
            amount: order.total * 100, currency: "INR", receipt: reference,
            notes: { reference }
          });
          await db.run("UPDATE payment_attempts SET provider_session_id = ?, status = 'pending' WHERE reference = ?",
            [providerOrder.id, reference]);
          return sendJson(response, 201, {
            reference, keyId: process.env.RAZORPAY_KEY_ID, providerOrderId: providerOrder.id,
            amount: providerOrder.amount, currency: providerOrder.currency,
            name: order.name, email: (await publicUser(db, session.user_id) || {}).email || ""
          });
        } catch (error) {
          await db.run("UPDATE payment_attempts SET status = 'failed' WHERE reference = ?", [reference]);
          throw error;
        }
      }
      if (url.pathname === "/api/payments/razorpay/verify" && request.method === "POST") {
        requirePaymentProvider("razorpay");
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Your session has expired. Sign in again." });
        const input = await readBody(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw validationError("Payment details are required.");
        }
        if (typeof input.reference !== "string" || typeof input.providerOrderId !== "string" ||
            typeof input.paymentId !== "string" || input.paymentId.length > 255 ||
            typeof input.signature !== "string") {
          throw validationError("Razorpay payment details are incomplete.");
        }
        const attempt = await db.get("SELECT * FROM payment_attempts WHERE reference = ? AND provider = 'razorpay'",
          [input.reference]);
        if (!attempt || attempt.provider_session_id !== input.providerOrderId || !ownsAttempt(session, attempt)) {
          return sendJson(response, 404, { error: "Payment attempt not found." });
        }
        const order = await verifyRazorpayPayment(db, attempt, input.paymentId, input.signature);
        return sendJson(response, 200, { order });
      }
      if (url.pathname === "/api/payments/stripe/create" && request.method === "POST") {
        requirePaymentProvider("stripe");
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Start a session before checkout." });
        const order = await calculateOrder(await readBody(request), db);
        if (order.pay !== "stripe") throw validationError("Choose Stripe at checkout.");
        const reference = await createPaymentAttempt(db, session, "stripe", order);
        try {
          const checkout = await createStripeSession(order, reference);
          await db.run("UPDATE payment_attempts SET provider_session_id = ?, status = 'pending' WHERE reference = ?",
            [checkout.id, reference]);
          return sendJson(response, 201, { reference, checkoutUrl: checkout.url });
        } catch (error) {
          await db.run("UPDATE payment_attempts SET status = 'failed' WHERE reference = ?", [reference]);
          throw error;
        }
      }
      if (url.pathname === "/api/payments/stripe/verify" && request.method === "POST") {
        requirePaymentProvider("stripe");
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Your session has expired. Sign in again." });
        const input = await readBody(request);
        if (!input || typeof input !== "object" || Array.isArray(input) ||
            typeof input.sessionId !== "string" || input.sessionId.length > 255) {
          throw validationError("Stripe payment session is required.");
        }
        const attempt = await db.get(
          "SELECT * FROM payment_attempts WHERE provider = 'stripe' AND provider_session_id = ?", [input.sessionId]);
        if (!attempt || !ownsAttempt(session, attempt)) {
          return sendJson(response, 404, { error: "Payment attempt not found." });
        }
        const paymentId = await verifiedStripeSession(input.sessionId, attempt);
        const order = await finishPayment(db, attempt, paymentId);
        return sendJson(response, 200, { order });
      }
      if (url.pathname === "/api/orders" && request.method === "GET") {
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Start a session before viewing orders." });
        const accountId = customerIdFor(session);
        const guestId = `guest:${session.guest_id}`;
        const rows = await db.all(`
          SELECT * FROM orders WHERE customer_id = ? OR customer_id = ? ORDER BY created_at DESC LIMIT 50
        `, [accountId, guestId]);
        return sendJson(response, 200, { orders: rows.map(toClientOrder) });
      }
      if (url.pathname === "/api/orders" && request.method === "POST") {
        const session = await findSession(request, db);
        if (!session) return sendJson(response, 401, { error: "Start a session before placing an order." });
        const input = await readBody(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw validationError("Order details are required.");
        }
        if (input.pay !== "cod") throw validationError("Online payments must be completed through secure checkout.");
        const order = await calculateOrder(input, db);
        const created = await saveOrder(db, customerIdFor(session), order, null, null);
        return sendJson(response, 201, { order: created });
      }
      if (url.pathname.startsWith("/api/")) return sendJson(response, 404, { error: "API route not found." });
      if (request.method !== "GET" && request.method !== "HEAD") {
        return sendJson(response, 405, { error: "Method not allowed." });
      }
      return staticFile(response, root, url.pathname, request.method);
    } catch (error) {
      if (!response.headersSent) {
        if (!error.statusCode) console.error("Request failed:", error);
        sendJson(response, error.statusCode || 500, {
          error: error.statusCode ? error.message : "The server could not complete the request.",
          ...(error.fields ? { fields: error.fields } : {})
        });
      } else {
        response.destroy(error);
      }
    }
  });
  server.requestTimeout = 30_000;
  return {
    server,
    async close() {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      await db.close();
    }
  };
}

if (require.main === module) {
  require("dotenv").config();
  (async () => {
    const app = await createApplication();
    const port = Number(process.env.PORT) || 3000;
    app.server.listen(port, () => console.log(`Crunch Coop is running at http://localhost:${port}`));
    let closing = false;
    const shutdown = () => {
      if (closing) return;
      closing = true;
      app.close().catch(error => {
        console.error("Server shutdown failed:", error);
        process.exitCode = 1;
      });
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  })().catch(error => {
    console.error("Server startup failed:", error);
    process.exitCode = 1;
  });
}

module.exports = { createApplication, calculateOrder };
