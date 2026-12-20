import { databaseOptions } from "../lib/database-options.mjs";
import pg from "pg";
const {TELEGRAM_BOT_TOKEN:token, TELEGRAM_ADMIN_ID:owner, TELEGRAM_MINI_APP_URL:url} = process.env;
if (process.env.VERCEL_ENV !== "preview" || !url || !owner || !token) throw Error("Missing preview configuration");
const client = new pg.Client(databaseOptions(process.env.DATABASE_URL));
await client.connect();
try {
  const result = await client.query("select current_schema() as schema, count(*) from telegram_orders");
  if (result.rows[0].schema !== "ismagic_preview") throw Error("Wrong schema");
  console.log("ISMAGIC isolated DB ready");
} finally { await client.end(); }
const page = await fetch(url);
console.log("ISMAGIC page", page.status, new URL(page.url).hostname);
if (!page.ok || !(await page.text()).includes("ISMAGIC")) throw Error("Preview requires login");
async function telegram(method, body) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST", headers: {"Content-Type":"application/json"}, body:JSON.stringify(body),
  });
  const data = await response.json();
  if (!data.ok) throw Error(method + " failed " + response.status);
  return data.result;
}
if ((await telegram("getMe", {})).username !== "ismagic_photo_test_bot") throw Error("Unexpected bot");
const result = await telegram("sendMessage", {
  chat_id:owner, text:"ISMAGIC · Закрытая проверка загрузки на Яндекс Диск",
  reply_markup:{inline_keyboard:[[{text:"Проверить загрузку фото",web_app:{url}}]]},
});
console.log("ISMAGIC launch button", result.message_id);

