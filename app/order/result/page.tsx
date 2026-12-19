import Link from "next/link";
import BrandLink from "@/components/BrandLink";
import { checkoutConfig, orderStatus } from "@/lib/website-checkout";
import { ORDER } from "@/lib/yookassa.mjs";
import { site } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = {title:"Статус заказа • ISMAGIC",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Result({searchParams}:{searchParams:Promise<{id?:string}>}) {
  const {id} = await searchParams;
  const cfg=checkoutConfig();
  let state:Awaited<ReturnType<typeof orderStatus>>|"unavailable"=null;
  if (cfg && typeof id==="string" && ORDER.test(id)) {
    try { state=await orderStatus(cfg,id); } catch { state="unavailable"; }
  }
  const labels={paid:cfg?.sandbox?"Тестовая оплата подтверждена":"Оплата подтверждена",pending:"Ждём подтверждения оплаты",canceled:"Оплата отменена",unavailable:"Не удалось проверить оплату"};
  return <main className="privacy-screen"><BrandLink/><article className="privacy-copy">
    <Link className="back-link" href="/">← В портфолио</Link>
    <h1>{state?labels[state]:"Заказ не найден"}</h1>
    {state && <p>Номер заказа: <code style={{overflowWrap:"anywhere"}}>{id}</code></p>}
    {state==="paid" && <p>{cfg?.sandbox?"Списаний не было.":"Сохрани номер заказа. Свяжемся с тобой по электронной почте, чтобы согласовать исходники."}</p>}
    {(state==="pending"||state==="unavailable") && <p>Обнови эту страницу чуть позже. Не плати повторно, пока не проверишь статус.</p>}
    <p>Помощь: <a href={site.vkUrl} rel="noreferrer">написать в VK</a>.</p>
  </article></main>;
}
