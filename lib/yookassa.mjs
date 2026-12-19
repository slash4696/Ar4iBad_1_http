export const PRICE = "490.00";
export const ORDER = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function hostedUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      ["yoomoney.ru", "yookassa.ru"].some(h => u.hostname === h || u.hostname.endsWith("." + h)) ? u.href : null;
  } catch { return null; }
}
export function paymentBody(order, origin) {
  return {
    amount: { value: PRICE, currency: "RUB" },
    capture: true,
    confirmation: { type: "redirect", return_url: new URL("/order/result?id=" + order, origin).href },
    description: "ISMAGIC: 10 обработанных кадров. Заказ " + order,
    metadata: { ismagic_order: order },
  };
}
export function paymentState(p, order, shop, sandbox) {
  if (!p || !ORDER.test(order) || typeof p.id !== "string" || !/^[0-9a-f-]{36}$/.test(p.id) ||
      p.metadata?.ismagic_order !== order || p.amount?.value !== PRICE ||
      p.amount?.currency !== "RUB" || String(p.recipient?.account_id) !== shop || p.test !== sandbox) return null;
  if (p.status === "succeeded" && p.paid === true) return "paid";
  if (p.status === "canceled") return "canceled";
  if (p.status === "pending" && p.paid === false) return "pending";
  return null;
}
