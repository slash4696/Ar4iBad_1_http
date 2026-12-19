import { checkoutConfig, startOrder } from "@/lib/website-checkout";
import { ORDER } from "@/lib/yookassa.mjs";
const respond = (text:string,status:number) => new Response(text,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request) {
  const cfg = checkoutConfig();
  if (!cfg) return respond("Оплата пока не открыта.",503);
  if (request.headers.get("origin")!==cfg.origin ||
    !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return respond("Недопустимый запрос.",403);
  const len = Number(request.headers.get("content-length"));
  if (!Number.isInteger(len) || len<1 || len>2048) return respond("Недопустимый запрос.",400);
  const form = await request.formData();
  const id = String(form.get("id")??"");
  if (!ORDER.test(id)) return respond("Вернитесь на страницу заказа.",400);
  const resultURL = new URL("/order/result?id="+id,cfg.origin);
  try {
    const r = await startOrder(cfg,id,String(form.get("email")??"").trim(),String(form.get("terms")??""));
    if (r.kind==="invalid") return respond("Проверьте электронную почту и согласие с условиями.",400);
    return Response.redirect(r.kind==="redirect"?r.url:resultURL.href,303);
  } catch {
    resultURL.searchParams.set("check","later");
    return Response.redirect(resultURL.href,303);
  }
}
