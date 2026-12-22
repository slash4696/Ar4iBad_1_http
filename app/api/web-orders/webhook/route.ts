import { reconcile } from "@/lib/web-orders";
import { readBoundedRequest } from "@/lib/telegram";
export async function POST(req:Request) {
  const event=await (await readBoundedRequest(req,65536)).json().catch(()=>null);
  const id=event?.object?.id;
  if(typeof id!=="string" || !/^[a-f0-9-]{36}$/i.test(id)) return new Response(null,{status:400});
  await reconcile(id);
  return Response.json({ok:true});
}
