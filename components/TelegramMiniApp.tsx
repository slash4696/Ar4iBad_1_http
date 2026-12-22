"use client";
import {WebAdmin} from "./WebOrder";

import { site } from "@/lib/site";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";

declare global {
  interface Window {
    Telegram?: { WebApp?: { openInvoice: (url: string, callback: (status: string) => void) => void; initData: string; ready: () => void; expand: () => void } };
  }
}

type OrderStatus = "awaiting_confirmation" | "awaiting_payment" | "paid" | "processing" | "completed" | "cancelled";
type Photo = { id: string; contentType: string };
type AdminOrder = {
  id: string;
  telegramId: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  wishes: string;
  priceRub: number;
  priceStars: number | null;
  photoCount: number;
  status: OrderStatus;
  createdAt: string;
  photos: Photo[];
};
type ClientOrder = { id: string; status: OrderStatus; priceRub: number; priceStars: number | null; photoCount: number; createdAt: string };

function formatOrderPrice(order: Pick<ClientOrder, "priceRub" | "priceStars">) {
  return order.priceStars == null ? `${order.priceRub} ₽` : `${order.priceStars} ⭐`;
}

const botUrl = "https://t.me/Ar4iBad_bot?start=miniapp";
const subscribeTelegram = () => () => undefined;
const getTelegramSnapshot = () => window.Telegram?.WebApp ?? null;
const getTelegramServerSnapshot = () => null;
const statusLabels: Record<OrderStatus, string> = {
  awaiting_confirmation: "На проверке",
  awaiting_payment: "Подтверждён, ждёт оплаты",
  paid: "Оплачен",
  processing: "В работе",
  completed: "Готов",
  cancelled: "Отменён",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function OrderReview({ order, initData, onAction }: { order: AdminOrder; initData: string; onAction: () => Promise<void> }) {
  const [photosVisible, setPhotosVisible] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const objectUrls = useRef<string[]>([]);

  useEffect(() => () => objectUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  async function togglePhotos() {
    if (photosVisible) {
      setPhotosVisible(false);
      return;
    }
    setPhotosVisible(true);
    if (photos.length || !order.photos.length) return;
    setLoadingPhotos(true);
    setError("");
    try {
      const urls = await Promise.all(order.photos.map(async (photo) => {
        const response = await fetch(`/api/miniapp/admin/uploads/${photo.id}`, { headers: { Authorization: `tma ${initData}` } });
        if (!response.ok) throw new Error("Не удалось загрузить закрытые фотографии.");
        return URL.createObjectURL(await response.blob());
      }));
      objectUrls.current.push(...urls);
      setPhotos(urls);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось открыть фотографии.");
    } finally {
      setLoadingPhotos(false);
    }
  }

  async function changeStatus(action: "confirm" | "cancel") {
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/miniapp/admin/orders", {
        method: "PATCH",
        headers: { Authorization: `tma ${initData}`, "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Не удалось изменить заказ.");
      await onAction();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось изменить заказ.");
    } finally {
      setWorking(false);
    }
  }

  const name = [order.firstName, order.lastName].filter(Boolean).join(" ");
  return (
    <article className="mini-order">
      <div className="mini-order-top">
        <div><strong>{name || "Пользователь Telegram"}</strong><small>{order.username ? `@${order.username}` : `ID ${order.telegramId}`}</small></div>
        <span className={`mini-status mini-status--${order.status}`}>{statusLabels[order.status]}</span>
      </div>
      <p className="mini-order-meta">№{order.id.slice(0, 8).toUpperCase()} · {formatDate(order.createdAt)} · {order.photoCount} фото · {formatOrderPrice(order)}</p>
      {order.wishes && <p className="mini-order-wishes">{order.wishes}</p>}
      <button className="mini-text-button" type="button" onClick={togglePhotos} disabled={loadingPhotos}>
        {loadingPhotos ? "Загружаю закрытые фото…" : photosVisible ? "Скрыть фото" : `Посмотреть фото (${order.photos.length})`}
      </button>
      {photosVisible && photos.length > 0 && <div className="mini-order-photos">{photos.map((src) => <Image key={src} src={src} alt="Исходное фото клиента" width={220} height={220} unoptimized />)}</div>}
      {order.status === "awaiting_confirmation" && <div className="mini-order-actions">
        <button type="button" className="button button--lime" onClick={() => changeStatus("confirm")} disabled={working}>Подтвердить заказ</button>
        <button type="button" className="mini-cancel" onClick={() => changeStatus("cancel")} disabled={working}>Отменить</button>
      </div>}
      {order.status === "awaiting_payment" && <p className="mini-payment-note">Заказ подтверждён. Клиент может открыть счёт в разделе «Мои заказы».</p>}
      {error && <p className="mini-error" role="alert">{error}</p>}
    </article>
  );
}

export default function TelegramMiniApp({ deliveredPhotos }: { deliveredPhotos: number }) {
  const webApp = useSyncExternalStore(subscribeTelegram, getTelegramSnapshot, getTelegramServerSnapshot);
  const initData = webApp?.initData ?? "";
  const insideTelegram = Boolean(initData);
  const [userName, setUserName] = useState("");
  const [telegramId, setTelegramId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [wishes, setWishes] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [clientOrders, setClientOrders] = useState<ClientOrder[]>([]);
  const [adminOrders, setAdminOrders] = useState<AdminOrder[]>([]);
  const [adminError, setAdminError] = useState("");
  const [adminLoading, setAdminLoading] = useState(false);

  const [paymentError, setPaymentError] = useState("");
  const loadClientOrders = useCallback(async (data: string) => {
    const response = await fetch("/api/miniapp/orders", { headers: { Authorization: `tma ${data}` }, cache: "no-store" });
    if (!response.ok) return;
    const result = await response.json() as { orders: ClientOrder[] };
    setClientOrders(result.orders);
  }, []);

  async function pay(orderId: string) {
    setPaymentError("");
    try {
      const response = await fetch("/api/miniapp/orders/" + orderId + "/invoice",{method:"POST",headers:{Authorization:"tma "+initData}});
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Не удалось открыть счёт.");
      webApp?.openInvoice(data.url, () => { void loadClientOrders(initData); });
    } catch (error) { setPaymentError(error instanceof Error ? error.message : "Ошибка открытия счёта."); }
  }

  const loadAdminOrders = useCallback(async (data: string) => {
    if (!data) return;
    setAdminLoading(true);
    setAdminError("");
    try {
      const response = await fetch("/api/miniapp/admin/orders", { headers: { Authorization: `tma ${data}` }, cache: "no-store" });
      const result = await response.json() as { orders?: AdminOrder[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Не удалось открыть заказы.");
      setAdminOrders(result.orders ?? []);
    } catch (reason) {
      setAdminError(reason instanceof Error ? reason.message : "Не удалось открыть заказы.");
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!webApp?.initData) {
      return;
    }
    webApp.ready();
    webApp.expand();

    void (async () => {
      try {
        const response = await fetch("/api/miniapp/session", {
          method: "POST",
          headers: { Authorization: `tma ${webApp.initData}` },
          cache: "no-store",
        });
        const data = await response.json() as { error?: string; isAdmin?: boolean; adminConfigured?: boolean; user?: { name: string; telegramId: string } };
        if (!response.ok) throw new Error(data.error || "Не удалось подтвердить Telegram-профиль.");
        if (cancelled) return;
        setUserName(data.user?.name ?? "");
        setTelegramId(data.user?.telegramId ?? "");
        setIsAdmin(data.isAdmin === true);
        setAdminConfigured(data.adminConfigured === true);
        setSessionReady(true);
        await loadClientOrders(webApp.initData);
        if (data.isAdmin === true) await loadAdminOrders(webApp.initData);
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Мини-приложение пока не подключено.");
      }
    })();
    return () => { cancelled = true; };
  }, [loadAdminOrders, loadClientOrders, webApp]);

  const starting = insideTelegram && !sessionReady && !error;

  function selectPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    const total = selected.reduce((sum, file) => sum + file.size, 0);
    const invalid = selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024 || file.size === 0);
    if (selected.length < 1 || selected.length > 10) {
      setError("Выберите от 1 до 10 фотографий.");
      setPhotos([]);
    } else if (invalid) {
      setError("Поддерживаются JPEG, PNG и WebP, до 4 МБ на фото.");
      setPhotos([]);
    } else if (total > 4 * 1024 * 1024) {
      setError("Общий размер фотографий не должен превышать 4 МБ.");
      setPhotos([]);
    } else {
      setError("");
      setPhotos(selected);
    }
    event.currentTarget.value = "";
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!photos.length) return setError("Добавьте от 1 до 10 исходных фотографий.");
    if (!consent) return setError("Подтвердите согласие на обработку данных.");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("wishes", wishes);
      form.set("consent", "true");
      for (const photo of photos) form.append("photos", photo, photo.name);
      const response = await fetch("/api/miniapp/orders", {
        method: "POST",
        headers: { Authorization: `tma ${initData}` },
        body: form,
      });
      const data = await response.json() as { error?: string; notified?: boolean };
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить заказ.");
      setPhotos([]);
      setWishes("");
      setConsent(false);
      setMessage(data.notified ? "Заказ записан. Я получил уведомление и проверю его." : "Заказ записан. Уведомление не отправилось; проверьте настройки Telegram-бота.");
      await loadClientOrders(initData);
      if (isAdmin) await loadAdminOrders(initData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить заказ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="miniapp-screen">
      <header className="miniapp-header">
        <Link className="wordmark" href="/" aria-label="ISMAGIC Ar4i Frame — на главную"><span className="brand-main">ISMAGIC</span><span className="brand-mark" aria-hidden="true">✳</span><span className="brand-sub">AR4I FRAME</span></Link>
        <span>НЕЙРОФОТОСЕССИЯ · {site.service.priceStars} ⭐</span>
      </header>
      <section className="miniapp-intro">
        <p className="session-label"><span className="signal-dot" /> {userName ? `Привет, ${userName}` : "ТВОИ ФОТО · ТВОЙ ОБРАЗ"}</p>
        <h1>Загрузим<br />твою историю.</h1>
        <p>Отправь от 1 до 10 исходных фотографий и опиши, какой образ хочешь увидеть. На выходе — {deliveredPhotos} кадров с обработкой.</p>
      </section>

      {!insideTelegram && <section className="miniapp-message">
        <h2>Открой в Telegram</h2>
        <p>Профиль, загрузка фото и заказы доступны только внутри Telegram Mini App.</p>
        <a className="button button--lime" href={botUrl} target="_blank" rel="noreferrer">Перейти к боту <span aria-hidden="true">↗</span></a>
      </section>}
      {insideTelegram && starting && <p className="miniapp-message" role="status">Подключаю Telegram…</p>}
      {insideTelegram && !starting && !sessionReady && error && <p className="mini-error" role="alert">{error}</p>}
      {insideTelegram && !starting && sessionReady && <>
        {!adminConfigured && <p className="mini-admin-hint">Ваш Telegram ID: <code>{telegramId}</code>. Сохраните этот номер в переменной <code>TELEGRAM_ADMIN_ID</code> на сервере, чтобы назначить владельца админом.</p>}
        <form className="miniapp-form" onSubmit={submitOrder}>
          <label className="mini-upload">
            <span className="mini-upload-mark" aria-hidden="true">＋</span>
            <span><strong>{photos.length ? `Выбрано фото: ${photos.length}` : "Добавить исходные фото"}</strong><small>JPEG, PNG или WebP · до 4 МБ каждое · общий размер до 4 МБ</small></span>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={selectPhotos} />
          </label>
          {photos.length > 0 && <ul className="mini-file-list">{photos.map((file, index) => <li key={`${file.name}-${file.size}-${index}`}>{file.name}<small>{(file.size / 1024 / 1024).toFixed(1)} МБ</small></li>)}</ul>}
          <label className="mini-field">Какой образ создать?
            <textarea value={wishes} onChange={(event) => setWishes(event.target.value)} maxLength={1000} rows={4} placeholder="Локации, стиль, настроение, любимые цвета…" />
            <small>{wishes.length}/1000</small>
          </label>
          <label className="consent mini-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Согласен на обработку Telegram ID, имени, пожеланий и загруженных фотографий для подготовки заказа. <Link href="/privacy" target="_blank" rel="noreferrer">Условия и контакты</Link></span></label>
          <p className="mini-payment-note">Цена — {site.service.priceStars} ⭐ за {deliveredPhotos} готовых кадров. После проверки автор подтвердит заказ; счёт появится в разделе «Мои заказы».</p>
          {error && <p className="mini-error" role="alert">{error}</p>}
          {message && <p className="mini-success" role="status">{message}</p>}
          <button className="button button--lime mini-submit" type="submit" disabled={busy || starting}>{busy ? "Сохраняю фото и заказ…" : "Отправить автору"}<span aria-hidden="true">↗</span></button>
        </form>

        <section className="mini-history">
          {paymentError && <p role="alert">{paymentError}</p>}
          <div className="mini-section-heading"><h2>Мои заказы</h2><button type="button" onClick={() => void loadClientOrders(initData)}>Обновить</button><span>{clientOrders.length}</span></div>
          {clientOrders.length === 0 ? <p className="mini-empty">Здесь появится статус отправленного заказа.</p> : <ul>{clientOrders.map((order) => <li key={order.id}><span><strong>{statusLabels[order.status]}</strong><small>№{order.id.slice(0, 8).toUpperCase()} · {formatDate(order.createdAt)} · {order.photoCount} исходных фото</small></span><b>{formatOrderPrice(order)}</b>{order.status === "awaiting_payment" && order.priceStars && <button className="button button--lime" onClick={() => void pay(order.id)}>Оплатить {order.priceStars} ⭐</button>}</li>)}</ul>}
        </section>

        {isAdmin && process.env.NEXT_PUBLIC_WEB_ORDERS==="1" && <WebAdmin initData={initData}/>}
        {isAdmin && <section className="mini-admin">
          <div className="mini-section-heading"><div><p className="session-label"><span className="signal-dot" /> ДОСТУП ПО TELEGRAM ID</p><h2>Заказы клиентов</h2></div><button className="mini-text-button" type="button" onClick={() => void loadAdminOrders(initData)} disabled={adminLoading}>{adminLoading ? "Обновляю…" : "Обновить"}</button></div>
          {adminError && <p className="mini-error" role="alert">{adminError}</p>}
          {!adminError && adminOrders.length === 0 && <p className="mini-empty">Заказов пока нет.</p>}
          <div className="mini-order-list">{adminOrders.map((order) => <OrderReview key={order.id} order={order} initData={initData} onAction={() => loadAdminOrders(initData)} />)}</div>
          <p className="mini-payment-note">После подтверждения клиент сможет оплатить заказ в Telegram Stars.</p>
        </section>}
      </>}
      <footer className="miniapp-footer"><Link href="/privacy">Обработка данных</Link><span>© ISMAGIC Ar4i Frame</span></footer>
    </main>
  );
}
