import { fetch } from "sdk";
import { relaySecret } from "./relay-secret.js";
export async function forward(update) {
  const response = await fetch("https://ar4i-bad-1-http.vercel.app/api/telegram/webhook", {method:"POST",headers:{"Content-Type":"application/json","X-Ismagic-Relay":relaySecret},body:fetch.body.json(update)});
  if (!response.ok) throw Error("Order service returned HTTP " + response.status);
}
