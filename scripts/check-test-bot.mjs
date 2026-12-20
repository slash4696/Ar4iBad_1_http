import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { uploadPhoto, downloadPhoto } from "../lib/yandex-disk.ts";

const token = process.env.TELEGRAM_BOT_TOKEN;
const owner = process.env.TELEGRAM_ADMIN_ID;
if (process.env.VERCEL_ENV !== "preview" || !token || !owner || !process.env.YANDEX_DISK_TOKEN) throw Error("Preview credentials required");
const api = "https://api.telegram.org/bot" + token + "/";
async function call(method, body) {
  const response = await fetch(api + method, { method: "POST", body, signal: AbortSignal.timeout(20000) });
  const result = await response.json();
  if (!result.ok) throw Error(method + " HTTP " + response.status);
  return result.result;
}
if ((await call("getMe")).username !== "ismagic_photo_test_bot") throw Error("Wrong bot");
const original = await readFile("public/images/neuro-camera.jpg");
const form = new FormData();
form.set("chat_id", owner);
form.set("document", new Blob([original], {type:"image/jpeg"}), "neuro-camera.jpg");
form.set("caption", "ISMAGIC · Проверка передачи фото через Telegram и Яндекс Диск. Тест без оплаты.");
const message = await call("sendDocument", form);
console.log("ISMAGIC Telegram document", message.message_id);
const file = await call("getFile", new URLSearchParams({file_id:message.document.file_id}));
const response = await fetch("https://api.telegram.org/file/bot" + token + "/" + file.file_path);
const bytes = Buffer.from(await response.arrayBuffer());
if (!response.ok || !original.equals(bytes)) throw Error("Telegram photo mismatch");
const order = randomUUID();
const key = "yadisk:" + order + "_" + randomUUID() + ".jpg";
await uploadPhoto(key, bytes);
console.log("ISMAGIC stored", key.slice(7));
const copy = await downloadPhoto(key, bytes.length);
if (!original.equals(copy)) throw Error("Photo mismatch");
console.log("ISMAGIC identical", copy.length);
const notice = await call("sendMessage", new URLSearchParams({
  chat_id: owner, text: "Тест ISMAGIC · Фото с камеры\nФайл из Telegram сохранён на Яндекс Диске и проверен скачиванием. Размер " + copy.length + " байт.\nИмя файла " + key.slice(7) + "\nЭто техническая проверка, заказ выполнять не нужно."
}));
console.log("ISMAGIC admin notification", notice.message_id);

