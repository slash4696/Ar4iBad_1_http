"use client";
import {useState,useEffect} from "react";

const api="/api/web-orders";
const labels:Record<string,string>={review:"На проверке",approved:"Можно оплатить",paid:"Оплачено",cancelled:"Отменено"};
async function request(options:RequestInit={},pay=false){
  const r=await fetch(api+(pay?"?pay":""),options);
  const data=await r.json();
  if(!r.ok) throw Error(data.error||"Попробуйте позже.");
  return data;
}
function key(){
  const id=localStorage.getItem("ismagic.order")||crypto.randomUUID();
  localStorage.setItem("ismagic.order",id);
  return {"x-order-key":id};
}
export function WebOrder(){
  const [order,setOrder]=useState<{id?:string;status?:string}>({});
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  async function run(form?:FormData,pay=false){
    setBusy(true);setError("");
    try{
      const data=await request({headers:key(),method:form||pay?"POST":"GET",body:form},pay);
      if(data.url){location.assign(data.url);return}
      setOrder(pay?await request({headers:key()}):data);
      if(data.notified===false)setError("Заявка сохранена, но уведомление не доставлено. Свяжитесь с автором.");
    }catch(e){setError(e instanceof Error?e.message:"Не удалось проверить заказ.")}
    finally{setBusy(false)}
  }
  useEffect(()=>{void run()},[]);
  return <div className="web-order">
    <div><span className="session-label">04　/　НЕЙРОФОТОСЕССИЯ</span>
      <h2>Твои 10 кадров<br/><em>за 490 ₽</em></h2>
      <p>Пришли исходники и расскажи об идее. После проверки заказа здесь появится кнопка оплаты через ЮKassa.</p>
      <p>Готовые кадры отправлю по указанному контакту в течение 3 часов — 3 дней после оплаты.</p></div>
    {order.status?<div aria-live="polite"><h3>№ {order.id?.slice(0,8)} · {labels[order.status]}</h3>
      <p>Открой эту страницу в том же браузере, чтобы проверить статус.</p>
      {order.status==="approved"&&<button className="button button--lime" disabled={busy} onClick={()=>run(undefined,true)}>Оплатить 490 ₽ ↗</button>}
      <button disabled={busy} onClick={()=>run()}>Обновить статус</button>
      {["paid","cancelled"].includes(order.status)&&<button onClick={()=>{localStorage.removeItem("ismagic.order");setOrder({})}}>Новый заказ</button>}</div>:
    <form onSubmit={e=>{e.preventDefault();void run(new FormData(e.currentTarget))}}>
      <label>Электронная почта или @ник в Telegram<input name="contact" required minLength={4} maxLength={120}/></label>
      <label>Какой образ создадим?<textarea name="wishes" maxLength={1000} rows={3}/></label>
      <label>1–10 фото · JPEG, PNG или WebP · до 4 МБ вместе<input type="file" required multiple name="photos" accept="image/jpeg,image/png,image/webp"/></label>
      <label><input type="checkbox" required name="consent"/> Согласен на обработку контакта и хранение фото на Яндекс Диске для выполнения заказа. <a href="/privacy" target="_blank">Политика данных</a></label>
      <button disabled={busy} className="button button--lime">{busy?"Подождите…":"Отправить на проверку ↗"}</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </div>
}
type Photo={key:string};
type Order={id:string;contact:string;wishes:string;photos:Photo[];status:string};
function PhotoView({photo,auth}:{photo:Photo;auth:string}){
  const [url,setUrl]=useState("");
  useEffect(()=>()=>{if(url) URL.revokeObjectURL(url)},[url]);
  return url?<img alt="Исходник" style={{maxWidth:"100%"}} src={url}/>:<button onClick={async()=>{
    const r=await fetch(api+"?photo="+encodeURIComponent(photo.key),{headers:{Authorization:auth}});
    if(r.ok)setUrl(URL.createObjectURL(await r.blob()));else alert("Не удалось открыть фото");
  }}>Открыть фото</button>
}
export function WebAdmin({initData}:{initData:string}){
  const [orders,setOrders]=useState<Order[]>([]);
  const [error,setError]=useState("");
  const auth="tma "+initData;
  async function load(id?:string,status?:string){
    try{
      const headers={Authorization:auth};
      if(id)await request({method:"PATCH",headers,body:JSON.stringify({id,status})});
      setOrders(await request({headers}));setError("");
    }catch{setError("Не удалось обновить заказы сайта.")}
  }
  return <section className="mini-admin"><h2>Сайт · 490 ₽</h2>
    <button className="mini-text-button" onClick={()=>load()}>Обновить заявки сайта</button>{error}
    {orders.map(o=><article key={o.id}><h3>№ {o.id.slice(0,8)} · {labels[o.status]}</h3>
      <p>{o.contact}</p><p>{o.wishes}</p>
      {o.photos.map(p=><PhotoView key={p.key} photo={p} auth={auth}/>)}
      {o.status==="review"&&<div><button className="button button--lime" onClick={()=>load(o.id,"approved")}>Подтвердить</button> <button onClick={()=>load(o.id,"cancelled")}>Отменить</button></div>}
    </article>)}</section>
}
