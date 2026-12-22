import { createHash, randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
import { checkout, notify, reconcile, settings } from "@/lib/web-orders";
import { getTelegramUserFromRequest, isTelegramAdmin, readBoundedRequest, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";
import { uploadPhoto, discardPhotos, downloadPhoto } from "@/lib/yandex-disk";

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function owner(req:Request) {
  const value=req.headers.get("x-order-key")||"";
  if(!/^[a-f0-9-]{36}$/.test(value)) throw new TelegramAuthError("Нет ключа заказа",403);
  return hash(value);
}
function admin(req:Request) {
  if(!isTelegramAdmin(getTelegramUserFromRequest(req).id)) throw new TelegramAuthError("Нет доступа",403);
}
const json=(data:unknown)=>Response.json(data,{headers:{"Cache-Control":"private, no-store"}});

export async function GET(req:Request) {
  try {
    settings();
    if(req.headers.has("authorization")) {
      admin(req);
      const key=new URL(req.url).searchParams.get("photo");
      if(key) {
        const {rows:[p]}=await pool.query("SELECT item->>'size' AS size,item->>'type' AS type FROM web_orders CROSS JOIN LATERAL jsonb_array_elements(photos) item WHERE item->>'key'=$1",[key]);
        if(!p) return new Response(null,{status:404});
        return new Response(await downloadPhoto(key,Number(p.size)),{headers:{"Content-Type":p.type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
      }
      return json((await pool.query("SELECT id,contact,wishes,photos,status FROM web_orders ORDER BY consent_at DESC LIMIT 100")).rows);
    }
    const key=owner(req);
    const {rows:[o]}=await pool.query("SELECT id,status,payment_id FROM web_orders WHERE owner_hash=$1",[key]);
    if(o?.payment_id && o.status==="approved") {
      await reconcile(o.payment_id);
      o.status=(await pool.query("SELECT status FROM web_orders WHERE id=$1",[o.id])).rows[0].status;
    }
    return json(o?{id:o.id,status:o.status}:{});
  } catch(e){return telegramErrorResponse(e)}
}

export async function PATCH(req:Request) {
  try {
    settings();
    admin(req);
    const {id,status}=await (await readBoundedRequest(req,512)).json();
    if(!["approved","cancelled"].includes(status)) throw new TelegramAuthError("Ошибка статуса",400);
    const result=await pool.query("UPDATE web_orders SET status=$1 WHERE id=$2 AND status='review'",[status,id]);
    if(!result.rowCount) throw new TelegramAuthError("Заказ уже обработан",409);
    return json({ok:true});
  } catch(e){return telegramErrorResponse(e)}
}

export async function POST(req:Request) {
  try {
    const {origin}=settings();
    if(req.headers.get("origin")!==origin) throw new TelegramAuthError("Недоступно",403);
    const key=owner(req);
    if(new URL(req.url).searchParams.has("pay")) return json(await checkout(key));
    const form=await (await readBoundedRequest(req,4259840)).formData();
    const contact=String(form.get("contact")||"").trim();
    const wishes=String(form.get("wishes")||"").trim();
    const files=form.getAll("photos");
    if(contact.length<4 || contact.length>120 || wishes.length>1000 || form.get("consent")!=="on" || !files.length || files.length>10)
      throw new TelegramAuthError("Проверьте контакт, согласие и количество фото.",400);
    const id=randomUUID();
    let total=0;
    const images=[];
    for(const file of files) {
      if(!(file instanceof File) || (total+=file.size)>4194304) throw new TelegramAuthError("Общий лимит 4 МБ",413);
      const bytes=Buffer.from(await file.arrayBuffer());
      const ext=bytes.subarray(0,3).toString("hex")==="ffd8ff"?"jpg":
        bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a"?"png":
        bytes.toString("ascii",0,4)==="RIFF" && bytes.toString("ascii",8,12)==="WEBP"?"webp":null;
      if(!ext) throw new TelegramAuthError("Нужны JPEG, PNG или WebP.",415);
      images.push({bytes,photo:{key:"yadisk:"+id+"_"+randomUUID()+"."+ext,size:file.size,type:"image/"+(ext==="jpg"?"jpeg":ext)}});
    }
    const source=hash(req.headers.get("x-vercel-forwarded-for")||"local");
    const db=await pool.connect();
    let uploading=false, committing=false;
    try {
      await db.query("BEGIN");
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[source]);
      const recent=await db.query("SELECT id FROM web_orders WHERE source_hash=$1 AND consent_at>now()-interval '10 minutes' LIMIT 3",[source]);
      if(recent.rows.length>=3) throw new TelegramAuthError("Повторите через 10 минут",429);
      await db.query("INSERT INTO web_orders(id,owner_hash,source_hash,contact,wishes,photos) VALUES($1,$2,$3,$4,$5,$6)",[id,key,source,contact,wishes,JSON.stringify(images.map(i=>i.photo))]);
      uploading=true;
      const results=await Promise.allSettled(images.map(i=>uploadPhoto(i.photo.key,i.bytes)));
      if(results.some(r=>r.status==="rejected")) throw Error("Disk unavailable");
      committing=true;
      await db.query("COMMIT");
    } catch(e) {
      await db.query("ROLLBACK").catch(()=>undefined);
      if(uploading&&!committing) await discardPhotos(images.map(i=>i.photo.key));
      throw e;
    } finally {db.release()}
    return json({id,status:"review",notified:await notify(id)});
  } catch(e){return telegramErrorResponse(e)}
}
