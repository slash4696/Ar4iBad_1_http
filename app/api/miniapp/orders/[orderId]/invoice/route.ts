import { payableOrderSql } from "@/lib/payable-order.mjs";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";
import { botCall, orderFromPayload, stars } from "@/lib/stars";

export async function POST(request: Request, {params}: {params:Promise<{orderId:string}>}) {
  if (process.env.VERCEL_ENV === "preview") return new Response(null, {status: 403});
  try {
    const user = getTelegramUserFromRequest(request);
    const {orderId} = await params;
    if (!orderFromPayload("ismagic:" + orderId)) throw new TelegramAuthError("Неверный номер заказа.",400);
    const result = await pool.query(payableOrderSql,[orderId,user.id,stars]);
    if (!result.rowCount) throw new TelegramAuthError("Счёт доступен после подтверждения заказа.",409);
    const hook = await botCall<{url:string;allowed_updates?:string[]}>("getWebhookInfo",{});
    const appUrl = process.env.TELEGRAM_MINI_APP_URL;
    if (!appUrl || hook.url !== new URL("/api/telegram/webhook", appUrl).href || !hook.allowed_updates?.includes("pre_checkout_query") || !hook.allowed_updates.includes("message")) {
      throw new TelegramAuthError("Подключение оплаты ещё не завершено.",503);
    }
    const url = await botCall<string>("createInvoiceLink",{title:"Нейрофотосессия ISMAGIC",description:"10 обработанных фотографий по подтверждённому заказу.",
      payload:"ismagic:"+orderId,currency:"XTR",provider_token:"",prices:[{label:"Нейрофотосессия",amount:stars}]});
    return NextResponse.json({url},{headers:{"Cache-Control":"no-store"}});
  } catch (error) { return telegramErrorResponse(error); }
}
