import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";
import { botCall, orderFromPayload, stars } from "@/lib/stars";

export async function POST(request: Request, {params}: {params:Promise<{orderId:string}>}) {
  try {
    const user = getTelegramUserFromRequest(request);
    const {orderId} = await params;
    if (!orderFromPayload("ismagic:" + orderId)) throw new TelegramAuthError("Неверный номер заказа.",400);
    const result = await pool.query("SELECT id FROM telegram_orders WHERE id=$1 AND telegram_id=$2 AND status='awaiting_payment' AND price_stars=$3",[orderId,user.id,stars]);
    if (!result.rowCount) throw new TelegramAuthError("Счёт доступен после подтверждения заказа.",409);
    const hook = await botCall<{url:string;allowed_updates?:string[]}>("getWebhookInfo",{});
    if (!hook.url || !hook.allowed_updates?.includes("pre_checkout_query") || !hook.allowed_updates.includes("message")) {
      throw new TelegramAuthError("Подключение оплаты ещё не завершено.",503);
    }
    const url = await botCall<string>("createInvoiceLink",{title:"Нейрофотосессия ISMAGIC",description:"10 обработанных фотографий по подтверждённому заказу.",
      payload:"ismagic:"+orderId,currency:"XTR",provider_token:"",prices:[{label:"Нейрофотосессия",amount:stars}]});
    return NextResponse.json({url},{headers:{"Cache-Control":"no-store"}});
  } catch (error) { return telegramErrorResponse(error); }
}
