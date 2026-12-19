import { randomUUID } from "node:crypto";
import Link from "next/link";
import BrandLink from "@/components/BrandLink";
import { checkoutConfig } from "@/lib/website-checkout";
import { site } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = {title:"Заказать нейрофотосессию • ISMAGIC", robots:{index:false,follow:false}};
export default function OrderPage() {
  const cfg=checkoutConfig();
  return <main className="privacy-screen"><BrandLink/><article className="privacy-copy">
    <Link className="back-link" href="/">← В портфолио</Link>
    <p className="session-label"><span className="signal-dot"/> ISMAGIC / заказ</p>
    <h1>Нейрофотосессия</h1>
    <p>10 обработанных кадров за <strong>490 ₽</strong>. Срок: 1–3 дня после получения подходящих исходников.</p>
    {cfg ? <form method="post" action="/api/order" style={{display:"grid",gap:"1rem",marginBlock:"1.5rem",maxWidth:"32rem"}}>
      {cfg.sandbox && <p><strong>Тестовый режим.</strong> Реальных платежей и заказов нет.</p>}
      <input name="id" type="hidden" value={randomUUID()}/>
      <label htmlFor="order-email">Электронная почта для связи по заказу</label>
      <input id="order-email" name="email" type="email" autoComplete="email" required maxLength={254}
        placeholder="name@example.ru" style={{padding:"0.9rem",width:"100%"}}/>
      <label><input type="checkbox" name="terms" value={cfg.termsVersion} required/> Принимаю <a href={cfg.terms}>условия заказа</a> и ознакомился с <Link href="/privacy">политикой обработки данных</Link>.</label>
      <button className="button button--lime" type="submit">{cfg.sandbox ? "К тестовой оплате" : "Перейти к оплате · 490 ₽"}</button>
      <p>Способ оплаты выбирается на защищённой странице ЮKassa. Мы не запрашиваем реквизиты карты.</p>
    </form> : <p>Онлайн-оплата пока закрыта.</p>}
    <p>Вопросы по заказу: <a href={site.vkUrl} rel="noreferrer">написать в VK</a>.</p>
  </article></main>;
}
