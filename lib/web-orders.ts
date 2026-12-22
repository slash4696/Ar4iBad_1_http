import { pool } from "@/lib/db";
import { matchesPayment, paymentBody } from "./web-payment.mjs";

export function settings() {
  const { WEB_SHOP_ID: shop, WEB_SHOP_SECRET: key, WEB_ORIGIN: origin, WEB_CHECKOUT: mode } = process.env;
  const test = mode === "test";
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith("https://") ||
      !shop || !key || !process.env.YANDEX_DISK_TOKEN || !process.env.TELEGRAM_BOT_TOKEN ||
      !/^\d+$/.test(process.env.TELEGRAM_ADMIN_ID || "") ||
      (test ? !key.startsWith("test_") : mode !== "live" || shop !== "1571642" ||
      !key.startsWith("live_") || process.env.VERCEL_ENV !== "production")) throw Error("Checkout disabled");
  return {shop,key,origin,test};
}

export async function notify(id:string, paid=false) {
  const r = await fetch("https://api.telegram.org/bot"+process.env.TELEGRAM_BOT_TOKEN+"/sendMessage", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chat_id:process.env.TELEGRAM_ADMIN_ID,
      text:"ISMAGIC · Сайт · 490 ₽ · "+id+"\n"+(paid?"Оплата получена":"Новая заявка. Откройте раздел «Сайт» в Mini App.")}),
    signal:AbortSignal.timeout(5000)
  }).catch(()=>null);
  return Boolean(r?.ok);
}

async function provider(id:string, order?:{id:string;attempt:string}) {
  const {shop,key,origin}=settings();
  const headers = new Headers({Authorization:"Basic "+Buffer.from(shop+":"+key).toString("base64")});
  if(order) {
    headers.set("Content-Type","application/json");
    headers.set("Idempotence-Key",order.attempt);
  }
  const r=await fetch("https://api.yookassa.ru/v3/payments"+(id?"/"+encodeURIComponent(id):""),{
    method:order?"POST":"GET",headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000),
    body:order?JSON.stringify(paymentBody(order,origin)):undefined
  });
  if(!r.ok) throw Error("Provider unavailable");
  return r.json();
}

export async function checkout(hash:string) {
  const {test}=settings();
  const {rows:[o]}=await pool.query("SELECT id,attempt,payment_id FROM web_orders WHERE owner_hash=$1 AND status='approved'",[hash]);
  if(!o) throw Error("Not approved");
  const p=o.payment_id?await provider(o.payment_id):await provider("",o);
  if(!p.id || p.test!==test || p.metadata?.order!==o.id || p.metadata.attempt!==o.attempt ||
    p.amount?.value!=="490.00" || p.amount.currency!=="RUB") throw Error("Invalid payment");
  const saved=await pool.query("UPDATE web_orders SET payment_id=$1 WHERE id=$2 AND attempt=$3 AND status='approved' AND (payment_id IS NULL OR payment_id=$1)",[p.id,o.id,o.attempt]);
  if(!saved.rowCount) throw Error("Order changed");
  if(p.status!=="pending") {
    await reconcile(p.id);
    return {};
  }
  const url=new URL(p.confirmation.confirmation_url);
  if(url.protocol!=="https:" || !["yoomoney.ru","yookassa.ru"].includes(url.hostname)) throw Error("Unexpected redirect");
  return {url:url.href};
}

export async function reconcile(id:string) {
  const {rows:[o]}=await pool.query("SELECT id,attempt,payment_id FROM web_orders WHERE payment_id=$1 AND status='approved'",[id]);
  if(!o) return;
  const p=await provider(id);
  if(p.id!==id || p.test!==settings().test) throw Error("Mismatch");
  if(p.status==="canceled") {
    await pool.query("UPDATE web_orders SET payment_id=NULL,attempt=gen_random_uuid() WHERE payment_id=$1 AND status='approved'",[id]);
  } else if(matchesPayment(p,o,settings().test)) {
    const result=await pool.query("UPDATE web_orders SET status='paid',paid_at=now() WHERE payment_id=$1 AND status='approved'",[id]);
    if(result.rowCount) await notify(o.id,true);
  }
}
