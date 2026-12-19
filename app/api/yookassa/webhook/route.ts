import { checkoutConfig, syncNotification } from "@/lib/website-checkout";
export async function POST(r:Request) {
  const cfg = checkoutConfig();
  if (!cfg) return new Response(null,{status:503});
  // Never treat the notification body as payment evidence. Requery the provider for known IDs.
  const length=Number(r.headers.get("content-length"));
  if (!Number.isInteger(length) || length<1 || length>65536) return new Response(null,{status:400});
  let body;
  try { body=await r.json(); } catch { return new Response(null,{status:400}); }
  if (!["payment.succeeded","payment.canceled"].includes(body?.event) || typeof body?.object?.id!=="string") return new Response(null,{status:200});
  try { await syncNotification(cfg,body.object.id); return new Response(null,{status:200}); }
  catch { return new Response(null,{status:503}); }
}
