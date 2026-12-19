import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import BrandLink from "@/components/BrandLink";
import { auth } from "@/lib/auth";
import { assertServerConfiguration,pool } from "@/lib/db";
export const dynamic = "force-dynamic";
type AdminOrder={id:string;email:string;sandbox:boolean;state:"pending"|"paid"|"canceled";created_at:Date;provider_id:string|null};
export default async function OrdersAdmin() {
  assertServerConfiguration();
  const session=await auth.api.getSession({headers:await headers()});
  if(!session) redirect("/auth?next=/admin/orders");
  if(session.user.role!=="admin") redirect("/account");
  let rows:AdminOrder[]|null=null;
  try {
    ({rows}=await pool.query<AdminOrder>(`SELECT id,email,sandbox,state,created_at,provider_id
      FROM website_orders WHERE state IN ('paid','canceled') ORDER BY created_at DESC LIMIT 100`));
  } catch { /* migration may not be installed */ }
  return <main className="dashboard-screen admin-screen"><header className="dashboard-header">
    <BrandLink/><Link href="/admin">← К заявкам</Link></header><section className="dashboard-panel">
    <h1>Заказы с сайта</h1>
    {rows===null?<p>Хранилище заказов не подключено.</p>:rows.length===0?<p>Подтверждённых платежей пока нет.</p>:
      <div className="admin-leads">{rows.map(o=><article className="admin-lead" key={o.id}>
        <h2>{o.sandbox?"Тест • ":""}{o.state==="paid"?"Оплачено":"Отменено"} · 490 ₽</h2>
        <p>{o.email}</p><p>Заказ: {o.id}</p>
        <p>Платёж ЮKassa: {o.provider_id}</p><time>{o.created_at.toLocaleString("ru-RU")}</time>
      </article>)}</div>}
  </section></main>;
}
