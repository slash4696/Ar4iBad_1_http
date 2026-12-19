const resources = "https://cloud-api.yandex.net/v1/disk/resources";
const photoKey = /^yadisk:([a-f0-9-]{36}_[a-f0-9-]{36}\.(?:jpg|png|webp))$/;

function auth() {
  const token = process.env.YANDEX_DISK_TOKEN;
  if (!token) throw Error("Missing app-folder token for Yandex Disk");
  return { Authorization: "OAuth " + token };
}

async function diskRequest(key: string, operation: "upload" | "download" | "delete") {
  const filename = photoKey.exec(key)?.[1];
  if (!filename) throw Error("Invalid private photo key");
  const remove = operation === "delete";
  const url = new URL(remove ? resources : resources + "/" + operation);
  url.searchParams.set("path", "app:/" + filename);
  if (remove) url.searchParams.set("permanently", "true");
  if (operation === "upload") url.searchParams.set("overwrite", "false");
  const response = await fetch(url, {
    method: remove ? "DELETE" : "GET", headers: auth(), cache: "no-store",
    redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok && !(remove && response.status === 404)) throw Error("Disk request failed: " + response.status);
  return response;
}

async function transferUrl(key: string, action: "upload" | "download") {
  const response = await diskRequest(key, action);
  const link = await response.json();
  return validateTransferUrl(new URL(link.href));
}

function validateTransferUrl(url: URL) {
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      !/\.(yandex\.net|yandex\.ru|yandex\.com)$/.test(url.hostname)) {
    throw Error("Unexpected Disk transfer host");
  }
  return url;
}

export async function uploadPhoto(key: string, bytes: Uint8Array) {
  const url = await transferUrl(key, "upload");
  const response = await fetch(url, {
    method: "PUT", body: new Uint8Array(bytes), redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 201) throw Error("Disk upload not confirmed: " + response.status);
}

export async function downloadPhoto(key: string, size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 4 * 1024 * 1024) throw Error("Invalid photo size");
  let url = await transferUrl(key, "download");
  const signal = AbortSignal.timeout(15000);
  let response = await fetch(url, { headers: auth(), redirect: "manual", cache: "no-store", signal });
  for (let count = 0; count < 5 && [301, 302, 303, 307, 308].includes(response.status); count++) {
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) throw Error("Missing Disk redirect URL");
    url = validateTransferUrl(new URL(location, url));
    // Redirects are signed. Never forward the OAuth token to another endpoint.
    response = await fetch(url, { redirect: "manual", cache: "no-store", signal });
  }
  if (!response.ok || !response.body) throw Error("Disk download failed");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.byteLength > size) {
      await reader.cancel();
      throw Error("Unexpected photo size");
    }
    bytes.set(value, offset);
    offset += value.byteLength;
  }
  if (offset !== size) throw Error("Incomplete photo");
  return bytes;
}

export async function discardPhotos(keys: string[]) {
  const results = await Promise.allSettled(keys.map(key => diskRequest(key, "delete")));
  if (results.some(result => result.status === "rejected")) console.error("Disk cleanup incomplete");
}
