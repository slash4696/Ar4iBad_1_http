import Script from "next/script";
import TelegramMiniApp from "@/components/TelegramMiniApp";
import { getSiteContent } from "@/lib/site-content";

export const metadata = { title: "Нейрофотосессия — ISMAGIC Ar4i Frame" };
export const dynamic = "force-dynamic";

export default async function MiniAppPage() {
  const content = await getSiteContent();
  return (
    <>
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      <TelegramMiniApp priceRub={content.productPrice} deliveredPhotos={content.deliveredPhotos} />
    </>
  );
}
