import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, readBoundedRequest, saveTelegramUser, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maxRequestBytes = 32 * 1024 * 1024;
const maxTotalPhotoBytes = 30 * 1024 * 1024;
const maxPhotoBytes = 12 * 1024 * 1024;

export async function GET(request: Request) {
  try {
    const user = getTelegramUserFromRequest(request);
    const { rows } = await pool.query(
      `SELECT id::text, status, price_rub AS "priceRub", photo_count AS "photoCount",
         created_at AS "createdAt"
       FROM telegram_orders WHERE telegram_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [user.id],
    );
    return NextResponse.json({ orders: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return telegramErrorResponse(error);
  }
}

function imageExtension(type: string, bytes: Uint8Array): string | null {
  if (type === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (type === "image/png" && bytes.subarray(0, 8).join(",") === "137,80,78,71,13,10,26,10") return "png";
  if (type === "image/webp" && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "webp";
  return null;
}

async function notifyOwner(order: { id: string; name: string; userId: string; username?: string; wishes: string; photoCount: number }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const adminId = process.env.TELEGRAM_ADMIN_ID;
  if (!token || !adminId || !/^\d+$/.test(adminId)) return false;

  const message = [
    "Новая заявка на нейрофотосессию",
    `Заказ: ${order.id}`,
    `Клиент: ${order.name}${order.username ? ` (@${order.username})` : ""}`,
    `Telegram ID: ${order.userId}`,
    `Исходных фото: ${order.photoCount}`,
    `Пожелания: ${order.wishes || "не указаны"}`,
    "Статус: ждёт подтверждения",
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: adminId, text: message }),
      signal: controller.signal,
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: Request) {
  const filesOnDisk: string[] = [];
  try {
    const user = getTelegramUserFromRequest(request);
    const boundedRequest = await readBoundedRequest(request, maxRequestBytes);
    if (!boundedRequest.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
      throw new TelegramAuthError("Не удалось прочитать фотографии.", 400);
    }

    let form: FormData;
    try {
      form = await boundedRequest.formData();
    } catch {
      throw new TelegramAuthError("Не удалось прочитать фотографии. Выберите их и попробуйте ещё раз.", 400);
    }

    const consent = form.get("consent");
    if (consent !== "true") throw new TelegramAuthError("Подтвердите согласие на обработку данных.", 400);
    const wishesValue = form.get("wishes");
    if (wishesValue !== null && typeof wishesValue !== "string") throw new TelegramAuthError("Проверьте поле пожеланий.", 400);
    const wishes = String(wishesValue ?? "").trim();
    if (wishes.length > 1000) throw new TelegramAuthError("Пожелания должны быть короче 1000 символов.", 400);

    const selectedFiles = form.getAll("photos");
    if (selectedFiles.length < 1 || selectedFiles.length > 10 || selectedFiles.some((file) => !(file instanceof File))) {
      throw new TelegramAuthError("Добавьте от 1 до 10 исходных фотографий.", 400);
    }

    let totalBytes = 0;
    const images: { id: string; filename: string; contentType: string; bytes: Uint8Array }[] = [];
    for (const entry of selectedFiles) {
      if (!(entry instanceof File) || entry.size < 1 || entry.size > maxPhotoBytes) {
        throw new TelegramAuthError("Каждая фотография должна весить не больше 12 МБ.", 413);
      }
      totalBytes += entry.size;
      if (totalBytes > maxTotalPhotoBytes) throw new TelegramAuthError("Общий размер фотографий должен быть не больше 30 МБ.", 413);
      const bytes = new Uint8Array(await entry.arrayBuffer());
      const extension = imageExtension(entry.type, bytes);
      if (!extension) throw new TelegramAuthError("Поддерживаются только настоящие фотографии JPEG, PNG и WebP.", 415);
      images.push({ id: randomUUID(), filename: `${randomUUID()}.${extension}`, contentType: entry.type, bytes });
    }

    const orderId = randomUUID();
    const storageRoot = path.join(process.env.PRIVATE_MEDIA_DIR || path.join(process.cwd(), "uploads", "telegram"));
    const userDirectory = path.join(storageRoot, user.id);
    await mkdir(userDirectory, { recursive: true });
    for (const image of images) {
      const filename = image.filename;
      const absolutePath = path.join(userDirectory, filename);
      const file = await open(absolutePath, "wx");
      filesOnDisk.push(absolutePath);
      try {
        await file.writeFile(image.bytes);
      } finally {
        await file.close();
      }
    }

    const client = await pool.connect();
    let clientName = user.firstName;
    let priceRub = 490;
    try {
      await client.query("BEGIN");
      const profile = await saveTelegramUser(client, user);
      clientName = profile.name;
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [user.id]);
      const recentOrders = await client.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM telegram_orders WHERE telegram_id = $1 AND created_at > NOW() - INTERVAL '5 minutes'",
        [user.id],
      );
      if (recentOrders.rows[0]?.count >= 3) throw new TelegramAuthError("Подождите несколько минут перед следующей заявкой.", 429);
      const contentResult = await client.query<{ content: { productPrice?: unknown } }>(
        "SELECT content FROM site_content WHERE id = 'home' FOR SHARE",
      );
      const configuredPrice = Number(contentResult.rows[0]?.content?.productPrice);
      if (Number.isInteger(configuredPrice) && configuredPrice > 0 && configuredPrice <= 1_000_000) priceRub = configuredPrice;
      await client.query(
        `INSERT INTO telegram_orders (id, telegram_id, wishes, price_rub, photo_count, consent_at, status)
         VALUES ($1, $2, $3, $4, $5, NOW(), 'awaiting_confirmation')`,
        [orderId, user.id, wishes, priceRub, images.length],
      );
      for (const image of images) {
        await client.query(
          `INSERT INTO telegram_uploads (id, telegram_id, storage_key, content_type, size_bytes, order_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [image.id, user.id, `${user.id}/${image.filename}`, image.contentType, image.bytes.byteLength, orderId],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    const notified = await notifyOwner({
      id: orderId,
      name: clientName,
      userId: user.id,
      username: user.username,
      wishes,
      photoCount: images.length,
    });
    return NextResponse.json(
      { orderId, status: "awaiting_confirmation", priceRub, notified },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    await Promise.all(filesOnDisk.map((filename) => rm(filename, { force: true }).catch(() => undefined)));
    return telegramErrorResponse(error);
  }
}
