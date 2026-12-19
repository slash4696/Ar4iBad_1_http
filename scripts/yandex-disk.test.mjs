import test from "node:test";
import assert from "node:assert/strict";
import { uploadPhoto, downloadPhoto, discardPhotos } from "../lib/yandex-disk.ts";

const key = "yadisk:01234567-1234-4456-8123-000000000001_01234567-1234-4456-8123-000000000002.jpg";

function mockDisk(t, handler) {
  const previous = process.env.YANDEX_DISK_TOKEN;
  process.env.YANDEX_DISK_TOKEN = "test-only";
  t.after(() => {
    if (previous === undefined) delete process.env.YANDEX_DISK_TOKEN;
    else process.env.YANDEX_DISK_TOKEN = previous;
  });
  t.mock.method(globalThis, "fetch", handler);
}

test("private upload, admin read and failed order cleanup", async t => {
  const bytes = Uint8Array.of(1, 2, 3);
  const requests = [];
  mockDisk(t, async (url, options) => {
    requests.push(options.method ?? "GET");
    if (url.hostname === "cloud-api.yandex.net") {
      assert.equal(options.headers.Authorization, "OAuth test-only");
      assert.equal(url.searchParams.get("path"), "app:/" + key.slice(7));
      if (options.method === "DELETE") return new Response(null, { status: 204 });
      return Response.json({ href: "https://transfer.dst.yandex.net" + url.pathname });
    }
    if (options.method === "PUT") {
      assert.equal(options.headers, undefined);
      assert.deepEqual(options.body, bytes);
      return new Response(null, { status: 201 });
    }
    assert.equal(options.headers.Authorization, "OAuth test-only");
    return new Response(bytes);
  });
  await uploadPhoto(key, bytes);
  assert.deepEqual(await downloadPhoto(key, 3), bytes);
  await discardPhotos([key]);
  assert.deepEqual(requests, ["GET", "PUT", "GET", "GET", "DELETE"]);
});

test("reject foreign links and invalid keys before forwarding credentials", async t => {
  mockDisk(t, async () => Response.json({ href: "https://yandex.ru.example.org/private" }));
  await assert.rejects(downloadPhoto(key, 3), /transfer host/);
  await assert.rejects(downloadPhoto("yadisk:../file.jpg", 3), /Invalid private/);
  assert.equal(fetch.mock.calls.length, 1);
});

test("do not report queued uploads or truncated downloads as complete", async t => {
  mockDisk(t, async (url, options) => {
    if (url.hostname === "cloud-api.yandex.net") return Response.json({ href: "https://transfer.dst.yandex.net/photo" });
    return options.method === "PUT" ? new Response(null, { status: 202 }) : new Response(Uint8Array.of(1));
  });
  await assert.rejects(uploadPhoto(key, Uint8Array.of(1)), /not confirmed/);
  await assert.rejects(downloadPhoto(key, 2), /Incomplete/);
});

test("admin route still serves legacy database photos and rejects non-admins", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const { default: ts } = await import("typescript");
  const { default: path } = await import("node:path");
  const file = new URL("../app/api/miniapp/admin/uploads/[uploadId]/route.ts", import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } });
  const handlers = {};
  const uploadId = "01234567-1234-4456-8123-000000000001";
  const photo = Uint8Array.of(10, 20, 30);
  let reads = 0;
  const modules = {
    "node:path": path,
    "node:fs/promises": {},
    "next/server": { NextResponse: Response },
    "@/lib/yandex-disk": {},
    "@/lib/telegram": {
      getTelegramUserFromRequest: request => ({ id: request.id }),
      isTelegramAdmin: id => id === "22",
      TelegramAuthError: Error,
      telegramErrorResponse: () => new Response(null, { status: 403 }),
    },
    "@/lib/db": { pool: { query: async () => {
      reads++;
      return { rows: [{ storage_key: "11/" + uploadId + ".jpg", photo_data: photo }] };
    } } },
  };
  runInNewContext(outputText, {
    exports: handlers, require: name => modules[name], process: { env: {}, cwd: () => "." },
  });
  const args = { params: Promise.resolve({ uploadId }) };
  assert.equal((await handlers.GET({ id: "11" }, args)).status, 403);
  assert.equal(reads, 0);
  const response = await handlers.GET({ id: "22" }, args);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), photo);
});

test("follow signed Disk redirects without forwarding the access token", async t => {
  mockDisk(t, async (url, options) => {
    if (url.hostname === "cloud-api.yandex.net") return Response.json({ href: "https://downloader.dst.yandex.ru/disk/photo" });
    if (url.hostname === "downloader.dst.yandex.ru") return Response.redirect("https://storage.yandex.net/photo");
    assert.equal(options.headers, undefined);
    return new Response(Uint8Array.of(42));
  });
  assert.deepEqual(await downloadPhoto(key, 1), Uint8Array.of(42));
});
