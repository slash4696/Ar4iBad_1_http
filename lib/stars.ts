import { pool } from "./db";
import { site } from "./site";

export const stars = site.service.priceStars;
type Checkout = { id: string; from: { id: number }; currency: string; total_amount: number; invoice_payload: string };
type Receipt = Pick<Checkout, "currency" | "total_amount" | "invoice_payload"> & { telegram_payment_charge_id: string };
export function orderFromPayload(payload: string) {
  return /^ismagic:([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/.exec(payload)?.[1] ?? null;
}
export async function botCall<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Error("Bot credentials missing");
  const res = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000), cache: "no-store"
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw Error("Telegram failed: " + method);
  return data.result as T;
}

export async function answerCheckout(q: Checkout) {
  const order = orderFromPayload(q.invoice_payload);
  let ok = false;
  if (order && q.currency === "XTR" && q.total_amount === stars) {
    const result = await pool.query(
      `UPDATE telegram_orders SET checkout_id=$1, checkout_at=now()
       WHERE id=$2 AND telegram_id=$3 AND price_stars=$4 AND status='awaiting_payment'
       AND (checkout_id IS NULL OR checkout_id=$1 OR checkout_at < now()-interval '15 minutes')`,
      [q.id, order, q.from.id, stars]);
    ok = result.rowCount === 1;
  }
  await botCall("answerPreCheckoutQuery", { pre_checkout_query_id:q.id, ok,
    ...(!ok && { error_message:"Заказ недоступен для оплаты. Обновите список заказов." }) });
}

export async function recordReceipt(userId: number, receipt: Receipt) {
  const order = orderFromPayload(receipt.invoice_payload);
  if (!order || receipt.currency !== "XTR") return;
  const charge = receipt.telegram_payment_charge_id;
  const client = await pool.connect();
  let refund = false;
  try {
    await client.query("BEGIN");
    const row = (await client.query("SELECT telegram_id, price_stars, status FROM telegram_orders WHERE id=$1 FOR UPDATE", [order])).rows[0];
    if (!row) throw Error("Unknown Stars order");
    const prior = (await client.query("SELECT disposition FROM telegram_payments WHERE charge_id=$1", [charge])).rows[0];
    if (prior) refund = prior.disposition === "refund_pending";
    else {
      refund = String(row.telegram_id) !== String(userId) || row.price_stars !== receipt.total_amount || row.status !== "awaiting_payment";
      await client.query("INSERT INTO telegram_payments(charge_id,order_id,telegram_id,amount,disposition) VALUES($1,$2,$3,$4,$5)",
        [charge,order,userId,receipt.total_amount,refund ? "refund_pending" : "accepted"]);
      if (!refund) await client.query("UPDATE telegram_orders SET status='paid',updated_at=now() WHERE id=$1", [order]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
  if (refund) {
    await botCall("refundStarPayment",{user_id:userId,telegram_payment_charge_id:charge});
    await pool.query("UPDATE telegram_payments SET disposition='refunded' WHERE charge_id=$1 AND disposition='refund_pending'", [charge]);
  }
}
