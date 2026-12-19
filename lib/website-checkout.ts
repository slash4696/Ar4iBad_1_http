import { pool } from "./db";
import { hostedUrl, ORDER, paymentBody, paymentState } from "./yookassa.mjs";

export function checkoutConfig() {
  const mode = process.env.YK_WEB_MODE;
  const shop = process.env.YK_WEB_SHOP_ID;
  const secret = process.env.YK_WEB_SECRET_KEY;
  const terms = process.env.YK_WEB_TERMS_URL;
  const termsVersion = process.env.YK_WEB_TERMS_VERSION;
  const database = process.env.DATABASE_URL;
  if ((mode !== "test" && mode !== "live") || !shop || !/^\d+$/.test(shop) || !secret ||
     !secret.startsWith(mode === "test" ? "test_" : "live_") || !database ||
     !terms || !termsVersion || !/^[a-z0-9._-]{1,40}$/i.test(termsVersion)) return null;
  if (mode === "live" && process.env.YK_WEB_RELEASE_APPROVED !== "true") return null;
  try {
    const origin = new URL(process.env.YK_WEB_ORIGIN ?? "");
    const t = new URL(terms, origin);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" ||
        origin.search || origin.hash || t.origin !== origin.origin || t.pathname === "/order") return null;
    return { sandbox: mode === "test", shop, secret, terms: t.href, termsVersion, origin: origin.origin };
  } catch { return null; }
}
export type Config = NonNullable<ReturnType<typeof checkoutConfig>>;
type State = "pending" | "paid" | "canceled";
type OrderRow = { id: string; email: string; terms_version: string; provider_id: string | null; state: State; created_at: Date };
const orderColumns = "id, email, terms_version, provider_id, state, created_at";
const findOrder = async (id: string, cfg: Config): Promise<OrderRow | undefined> =>
  (await pool.query<OrderRow>("SELECT " + orderColumns + " FROM website_orders WHERE id=$1 AND sandbox=$2 AND shop_id=$3",
    [id,cfg.sandbox,cfg.shop])).rows[0];

async function provider(cfg: Config, path: string, request?: {order: string}) {
  const headers: Record<string,string> = {
    Authorization: "Basic " + Buffer.from(cfg.shop+":"+cfg.secret).toString("base64"),
    Accept: "application/json",
  };
  if (request) {
    headers["Content-Type"] = "application/json";
    headers["Idempotence-Key"] = request.order;
  }
  const r = await fetch("https://api.yookassa.ru/v3/payments"+path, {
    method: request ? "POST" : "GET", headers, cache:"no-store",
    ...(request ? {body:JSON.stringify(paymentBody(request.order,cfg.origin))} : {}),
    redirect:"error", signal:AbortSignal.timeout(7500),
  });
  if (!r.ok) throw new Error("Provider unavailable");
  return r.json();
}
async function persist(row: OrderRow, cfg: Config, p: Awaited<ReturnType<typeof provider>>) {
  const state = paymentState(p,row.id,cfg.shop,cfg.sandbox);
  if (!state || (row.provider_id && row.provider_id !== p.id)) throw new Error("Unmatched payment");
  const r = await pool.query<{state:State}>(`UPDATE website_orders SET provider_id=$1,
    state=CASE WHEN state='pending' THEN $2 ELSE state END, checked_at=NOW()
    WHERE id=$3 AND sandbox=$4 AND shop_id=$5 AND (provider_id IS NULL OR provider_id=$1) RETURNING state`,
    [p.id,state,row.id,cfg.sandbox,cfg.shop]);
  if (!r.rowCount) throw new Error("Unmatched order");
  return r.rows[0].state;
}
export async function startOrder(cfg: Config, id: string, email: string, terms: string) {
  if (!ORDER.test(id) || terms !== cfg.termsVersion || email.length > 254 ||
      !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)) return { kind:"invalid" } as const;
  await pool.query(`INSERT INTO website_orders (id,email,terms_version,sandbox,shop_id)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, [id,email,terms,cfg.sandbox,cfg.shop]);
  const row = await findOrder(id,cfg);
  if (!row || row.email !== email || row.terms_version !== terms) return { kind:"invalid" } as const;
  if (row.state !== "pending") return { kind:"status" } as const;
  if (!row.provider_id && Date.now()-row.created_at.getTime()>30*60*1000) return {kind:"status"} as const;
  const p = row.provider_id ? await provider(cfg,"/"+row.provider_id) : await provider(cfg,"",{order:id});
  const state = await persist(row,cfg,p);
  const url = state === "pending" ? hostedUrl(p.confirmation?.confirmation_url) : null;
  return url ? {kind:"redirect",url} as const : {kind:"status"} as const;
}
export async function orderStatus(cfg: Config,id:string) {
  if (!ORDER.test(id)) return null;
  const row = await findOrder(id,cfg);
  if (!row) return null;
  if (row.state !== "pending" || !row.provider_id) return row.state;
  return persist(row,cfg,await provider(cfg,"/"+row.provider_id));
}
export async function syncNotification(cfg:Config,id:string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const r = await pool.query<OrderRow>("SELECT "+orderColumns+" FROM website_orders WHERE provider_id=$1 AND sandbox=$2 AND shop_id=$3 AND state='pending'",[id,cfg.sandbox,cfg.shop]);
  const row = r.rows[0];
  if (row) await persist(row,cfg,await provider(cfg,"/"+id));
}
