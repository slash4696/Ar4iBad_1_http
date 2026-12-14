const token = process.env.TELEGRAM_BOT_TOKEN;
const appUrl = new URL(process.env.TELEGRAM_MINI_APP_URL || "about:blank");
if (!token || appUrl.protocol !== "https:" || appUrl.pathname !== "/miniapp" || appUrl.username || appUrl.password) {
  throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_MINI_APP_URL=https://your-domain/miniapp on the server.");
}
async function telegram(method, payload = {}) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(method + " failed (HTTP " + response.status + ")");
  return data.result;
}
const me = await telegram("getMe");
if (me.username?.toLowerCase() !== "ar4ibad_bot") throw new Error("Token belongs to a different bot.");
const page = await fetch(appUrl, { redirect: "error", signal: AbortSignal.timeout(15000) });
if (!page.ok || !(await page.text()).includes("ISMAGIC")) throw new Error("The Mini App is not available at the configured URL.");
await telegram("setChatMenuButton", { menu_button: { type: "web_app", text: "Оформить заказ", web_app: { url: appUrl.href } } });
const menu = await telegram("getChatMenuButton");
if (menu.type !== "web_app" || menu.web_app?.url !== appUrl.href) throw new Error("Bot menu verification failed.");
console.log("Bot menu verified for @" + me.username);