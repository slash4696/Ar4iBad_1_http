import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(request: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const url = process.env.TELEGRAM_MINI_APP_URL;
  if (!token || !url) return new Response(null, { status: 503 });
  const expected = createHmac("sha256", token).update("ismagic:webhook:v1").digest("hex");
  const secret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!/^[a-f0-9]{64}$/.test(secret) || !timingSafeEqual(Buffer.from(secret), Buffer.from(expected))) {
    return new Response(null, { status: 403 });
  }
  const { message } = await request.json();
  if (message?.chat?.type === "private" && /^\/start(?:@Ar4iBad_bot)?(?:\s|$)/i.test(message.text ?? "")) {
    const reply = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: message.chat.id, text: "Привет! Выбери исходные фото и опиши образ в форме заказа.",
        reply_markup: { inline_keyboard: [[{ text: "Оформить заказ", web_app: { url } }]] } }),
      signal: AbortSignal.timeout(8000)
    });
    if (!reply.ok && reply.status !== 403) return new Response(null, { status: 502 });
  }
  return new Response(null, { status: 204 });
}