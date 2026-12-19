import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";
import path from "node:path";
import ts from "typescript";
import * as disk from "../lib/yandex-disk.ts";

if (process.env.VERCEL_ENV !== "preview" || !process.env.YANDEX_DISK_TOKEN) {
  throw Error("Requires a Preview deployment with app-folder access");
}

const photos = new Map();
const database = {
  async connect() { return this; },
  release() {},
  async query(sql, args) {
    if (sql.includes("INSERT INTO telegram_uploads")) {
      assert.ok(!sql.includes("photo_data"));
      const [id, , storage_key, content_type, size_bytes] = args;
      photos.set(id, { storage_key, content_type, size_bytes });
    }
    if (sql.includes("FROM telegram_uploads")) return { rows: [photos.get(args[0])] };
    return { rows: [] };
  },
};

class AuthError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
const modules = {
  "node:crypto": { randomUUID },
  "node:fs/promises": {},
  "node:path": path,
  "next/server": { NextResponse: Response },
  "@/lib/site": { site: { service: { priceStars: 250 } } },
  "@/lib/db": { pool: database },
  "@/lib/yandex-disk": disk,
  "@/lib/telegram": {
    TelegramAuthError: AuthError,
    getTelegramUserFromRequest: request => ({ id: request.headers.get("test-user") }),
    isTelegramAdmin: id => id === "22",
    readBoundedRequest: request => request,
    saveTelegramUser: async () => ({ name: "Disk test" }),
    telegramErrorResponse: error => {
      if (!(error instanceof AuthError)) throw error;
      return new Response(null, { status: error.status });
    },
  },
};
function route(name) {
  const source = readFileSync("app/api/miniapp/" + name + "/route.ts", "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } });
  const handlers = {};
  runInNewContext(outputText, {
    exports: handlers, require: name => modules[name], File, Buffer, Uint8Array, process: { env: {} },
  });
  return handlers;
}
const { POST } = route("orders");
const { GET } = route("admin/uploads/[uploadId]");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const form = new FormData();
form.set("consent", "true");
form.append("photos", new Blob([png], { type: "image/png" }), "check.png");
const base = "https://example.org/api/miniapp/";
const result = await POST(new Request(base + "orders", { method: "POST", body: form, headers: { "test-user": "11" } }));
console.log("Disk check POST", result.status);
assert.equal(result.status, 201);
const [uploadId, photo] = photos.entries().next().value;
console.log("Disk check filename", photo.storage_key.slice(7));
const read = user => GET(new Request(base + "admin/uploads/" + uploadId, { headers: { "test-user": user } }), {
  params: Promise.resolve({ uploadId }),
});
const denied = await read("11");
console.log("Disk check nonadmin", denied.status);
assert.equal(denied.status, 403);
const response = await read("22");
console.log("Disk check admin", response.status);
assert.equal(response.status, 200);
assert.equal(response.headers.get("content-type"), "image/png");
assert.equal(response.headers.get("cache-control"), "private, no-store");
assert.ok(png.equals(Buffer.from(await response.arrayBuffer())));
console.log("Disk check identical bytes", png.length);

