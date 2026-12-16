import { answerCheckout, recordReceipt, botCall } from "@/lib/stars";
import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(request: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const url = process.env.TELEGRAM_MINI_APP_URL;
  if (!token || !url) return new Response(null, { status: 503 });
  const expected = createHmac("sha256", token).update("ismagic:webhook:v1").digest("hex");
  const secret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  const relay = request.headers.get("x-ismagic-relay") ?? "";
  const relayKey = process.env.TELEGRAM_RELAY_SECRET ?? "";
  const relayOk = /^[a-f0-9]{64}$/.test(relayKey) && /^[a-f0-9]{64}$/.test(relay) && timingSafeEqual(Buffer.from(relay),Buffer.from(relayKey));
  if (!relayOk && (!/^[a-f0-9]{64}$/.test(secret) || !timingSafeEqual(Buffer.from(secret), Buffer.from(expected)))) {
    return new Response(null, { status: 403 });
  }
  const { message, pre_checkout_query: checkout } = await request.json();
  if (checkout) await answerCheckout(checkout);
  if (message?.successful_payment) await recordReceipt(message.from.id,message.successful_payment);
  if (message?.chat?.type === "private" && /^\/paysupport(?:@Ar4iBad_bot)?(?:\s|$)/i.test(message.text ?? "")) {
    await botCall("sendMessage",{chat_id:message.chat.id,text:"По вопросам оплаты и возврата напишите на royalrich001@gmail.com и укажите номер заказа из мини-приложения."});
  }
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