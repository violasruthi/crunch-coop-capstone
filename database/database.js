"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const DATA = require("../shared/menu-data");

class Database {
  constructor(driver, postgres) {
    this.driver = driver;
    this.postgres = postgres;
  }

  async exec(sql) {
    if (this.postgres) await this.driver.query(sql);
    else this.driver.exec(sql);
  }

  async all(sql, params = []) {
    if (this.postgres) {
      let index = 0;
      const result = await this.driver.query(sql.replace(/\?/g, () => `$${++index}`), params);
      return result.rows;
    }
    return this.driver.prepare(sql).all(...params);
  }

  async get(sql, params = []) {
    return (await this.all(sql, params))[0];
  }

  async run(sql, params = []) {
    if (this.postgres) {
      let index = 0;
      const result = await this.driver.query(sql.replace(/\?/g, () => `$${++index}`), params);
      return { changes: result.rowCount };
    }
    const result = this.driver.prepare(sql).run(...params);
    return { changes: result.changes };
  }

  async close() {
    if (this.postgres) await this.driver.end();
    else this.driver.close();
  }
}

async function createDatabase(options = {}) {
  let database;
  if (!options.dbPath && process.env.SUPABASE_DB_URL) {
    let url;
    try {
      url = new URL(process.env.SUPABASE_DB_URL);
    } catch {
      throw new Error("SUPABASE_DB_URL must be a valid Supabase PostgreSQL connection string.");
    }
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        (!url.hostname.endsWith(".supabase.co") && !url.hostname.endsWith(".pooler.supabase.com"))) {
      throw new Error("SUPABASE_DB_URL must point to a Supabase PostgreSQL host.");
    }
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, max: 5 });
    database = new Database(pool, true);
  } else if (options.dbPath) {
    const filePath = options.dbPath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const sqlite = new DatabaseSync(filePath);
    sqlite.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    database = new Database(sqlite, false);
  } else {
    throw new Error("Set SUPABASE_DB_URL to your Supabase PostgreSQL connection string.");
  }

  const schema = [
    `CREATE TABLE IF NOT EXISTS menu (
      id TEXT PRIMARY KEY,
      data_json TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      mode TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      pay TEXT NOT NULL,
      note TEXT NOT NULL,
      promo TEXT,
      total INTEGER NOT NULL,
      items_json TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      guest_id TEXT NOT NULL,
      expires_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS payment_attempts (
      reference TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_session_id TEXT,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL,
      order_id TEXT,
      payment_id TEXT,
      created_at BIGINT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at)",
    "CREATE INDEX IF NOT EXISTS orders_customer_created ON orders(customer_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS payment_attempts_provider_session ON payment_attempts(provider, provider_session_id)"
  ];
  try {
    for (const statement of schema) await database.exec(statement);

    for (const item of DATA.menu) {
      await database.run(`
        INSERT INTO menu (id, data_json) VALUES (?, ?)
        ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json
      `, [item.id, JSON.stringify(item)]);
    }
  } catch (error) {
    await database.close();
    throw error;
  }
  return database;
}

module.exports = { createDatabase };
