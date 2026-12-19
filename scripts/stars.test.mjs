import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Run the actual handler with an isolated database and a recording Bot API.
const source = readFileSync(new URL("../lib/stars.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} });
const id = "00000000-1234-4456-babc-000000000001";
const receipt = { invoice_payload: "ismagic:" + id, currency: "XTR", total_amount: 250, telegram_payment_charge_id: "test-1" };

function fixture(t, admin = "22") {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  database.exec(`
    CREATE TABLE telegram_orders(id TEXT PRIMARY KEY, telegram_id INTEGER, price_stars INTEGER, status TEXT, updated_at TEXT);
    CREATE TABLE telegram_payments(charge_id TEXT PRIMARY KEY, order_id TEXT, telegram_id INTEGER,
      amount INTEGER, disposition TEXT, admin_notified_at TEXT, client_notified_at TEXT);
    INSERT INTO telegram_orders VALUES ('${id}', 11, 250, 'awaiting_payment', NULL);
  `);
  database.function("now", () => "sent");
  const log = [];
  const failOnce = new Set();
  const mock = {
    async query(sql, args = []) {
      const statement = database.prepare(sql.replace(" FOR UPDATE", ""));
      const bindings = Object.fromEntries(args.map((value, index) => ["$" + (index + 1), value]));
      return { rows: statement.all(bindings) };
    },
    // SQLite uses one connection. Serialize transactions in the same way as the receipt row lock.
    async connect() {
      const previous = this.ready;
      this.ready = new Promise(resolve => { this.unlock = resolve; });
      const release = this.unlock;
      await previous;
      return { query: this.query, release };
    },
  };
  const handlers = {};
  runInNewContext(outputText, {
    exports: handlers, AbortSignal,
    require(name) {
      if (name === "./db") return { pool: mock };
      if (name === "./site") return { site: { service: { priceStars: 250 } } };
      throw Error("Unexpected dependency");
    },
    process: { env: { TELEGRAM_ADMIN_ID: admin, TELEGRAM_BOT_TOKEN: "stub", TELEGRAM_MINI_APP_URL: "https://example.org/miniapp" } },
    async fetch(url, options) {
      const body = JSON.parse(options.body);
      if (failOnce.delete(body.chat_id)) throw Error("Simulated outage");
      log.push({ method: url.split("/").at(-1), ...body });
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    },
  });
  return { record: handlers.recordReceipt, log, database, failOnce };
}

test("250 Stars, concurrent retries, and a second charge", async t => {
  const { record, log, database } = fixture(t);
  await Promise.all([record(11, receipt), record(11, receipt)]);
  assert.equal(database.prepare("SELECT status FROM telegram_orders").get().status, "paid");
  assert.equal(database.prepare("SELECT count(*) AS n FROM telegram_payments").get().n, 1);
  assert.deepEqual(log.map(entry => entry.chat_id).sort(), ["11", "22"]);
  assert.ok(log.every(entry => entry.text.includes("250") && entry.text.includes("00000000")));
  await record(11, { ...receipt, telegram_payment_charge_id: "test-2" });
  assert.equal(log.length, 3);
  assert.equal(log[2].method, "refundStarPayment");
  await assert.rejects(record(12, receipt), /Conflicting/);
});

test("an admin outage retries only the missing notice", async t => {
  const { record, log, failOnce, database } = fixture(t);
  failOnce.add("22");
  await assert.rejects(record(11, receipt), /delivery failed/);
  assert.equal(database.prepare("SELECT status FROM telegram_orders").get().status, "paid");
  await record(11, receipt);
  assert.deepEqual(log.map(entry => entry.chat_id), ["11", "22"]);
});

test("one chat receives one notice when the owner is also the customer", async t => {
  const { record, log } = fixture(t, "11");
  await record(11, receipt);
  assert.equal(log.length, 1);
});

test("wrong amount, wrong customer and unconfirmed orders never trigger success notices", async t => {
  const { record, log, database } = fixture(t);
  await record(11, { ...receipt, currency: "RUB" });
  await record(11, { ...receipt, total_amount: 249 });
  await record(12, { ...receipt, telegram_payment_charge_id: "test-2" });
  database.exec("UPDATE telegram_orders SET status='awaiting_confirmation'");
  await record(11, { ...receipt, telegram_payment_charge_id: "test-3" });
  assert.deepEqual(log.map(entry => entry.method), Array(3).fill("refundStarPayment"));
  assert.equal(database.prepare("SELECT status FROM telegram_orders").get().status, "awaiting_confirmation");
});
