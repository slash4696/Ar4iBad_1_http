import { createHmac, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { NextResponse } from "next/server";

export type VerifiedTelegramUser = {
  id: string;
  firstName: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
};

export class TelegramAuthError extends Error {
  constructor(message: string, readonly status = 401) {
    super(message);
    this.name = "TelegramAuthError";
  }
}

export function telegramErrorResponse(error: unknown) {
  if (error instanceof TelegramAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "Сервис временно недоступен. Попробуйте позже." }, { status: 503 });
}

export function verifyTelegramInitData(initData: string): VerifiedTelegramUser {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new TelegramAuthError("Telegram Mini App ещё не настроен.", 503);
  if (initData.length < 1 || initData.length > 16_384) throw new TelegramAuthError("Некорректные данные Telegram.");

  const params = new URLSearchParams(initData);
  const hashes = params.getAll("hash");
  if (hashes.length !== 1 || !/^[a-f0-9]{64}$/i.test(hashes[0])) throw new TelegramAuthError("Не удалось подтвердить Telegram-сессию.");

  const entries = [...params.entries()].filter(([key]) => key !== "hash");
  if (new Set(entries.map(([key]) => key)).size !== entries.length) throw new TelegramAuthError("Некорректные данные Telegram.");

  const authDateValues = params.getAll("auth_date");
  const userValues = params.getAll("user");
  if (authDateValues.length !== 1 || userValues.length !== 1) throw new TelegramAuthError("В Telegram-сессии не хватает данных пользователя.");

  const authDate = Number(authDateValues[0]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 24 * 60 * 60) {
    throw new TelegramAuthError("Срок действия Telegram-сессии истёк. Закройте и снова откройте мини-приложение.");
  }

  const checkString = entries
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(token).digest();
  const expectedHash = createHmac("sha256", secretKey).update(checkString).digest();
  const receivedHash = Buffer.from(hashes[0], "hex");
  if (receivedHash.length !== expectedHash.length || !timingSafeEqual(receivedHash, expectedHash)) {
    throw new TelegramAuthError("Подпись Telegram не прошла проверку.");
  }

  let user: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown; language_code?: unknown };
  try {
    user = JSON.parse(userValues[0]) as typeof user;
  } catch {
    throw new TelegramAuthError("Не удалось прочитать профиль Telegram.");
  }
  if (typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id < 1 || typeof user.first_name !== "string" || user.first_name.length < 1) {
    throw new TelegramAuthError("В Telegram-сессии не хватает данных пользователя.");
  }

  return {
    id: String(user.id),
    firstName: user.first_name.slice(0, 128),
    ...(typeof user.last_name === "string" ? { lastName: user.last_name.slice(0, 128) } : {}),
    ...(typeof user.username === "string" ? { username: user.username.slice(0, 64) } : {}),
    ...(typeof user.language_code === "string" ? { languageCode: user.language_code.slice(0, 16) } : {}),
  };
}

export function isTelegramAdmin(userId: string): boolean {
  const configuredId = process.env.TELEGRAM_ADMIN_ID;
  return Boolean(configuredId && /^\d+$/.test(configuredId) && userId === configuredId);
}

export function getTelegramUserFromRequest(request: Request): VerifiedTelegramUser {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("tma ")) throw new TelegramAuthError("Откройте мини-приложение через Telegram.");
  const user = verifyTelegramInitData(authorization.slice(4));
  if (process.env.VERCEL_ENV === "preview" && !isTelegramAdmin(user.id)) {
    throw new TelegramAuthError("Private ISMAGIC preview", 403);
  }
  return user;
}

export async function readBoundedRequest(request: Request, maxBytes: number): Promise<Request> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const length = Number(contentLength);
    if (!Number.isSafeInteger(length) || length < 0) throw new TelegramAuthError("Некорректный размер загрузки.", 400);
    if (length > maxBytes) throw new TelegramAuthError("Загрузка слишком большая. Уменьшите размер фотографий.", 413);
  }

  if (!request.body) return request;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new TelegramAuthError("Загрузка слишком большая. Уменьшите размер фотографий.", 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof TelegramAuthError) throw error;
    throw new TelegramAuthError("Не удалось прочитать загрузку. Попробуйте ещё раз.", 400);
  }

  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  return new Request("http://telegram-mini-app.local/upload", { method: "POST", headers, body: bytes });
}

export async function saveTelegramUser(queryable: Pool | PoolClient, user: VerifiedTelegramUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  await queryable.query(
    `INSERT INTO telegram_users (telegram_id, first_name, last_name, username, language_code, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (telegram_id) DO UPDATE SET first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name, username = EXCLUDED.username,
       language_code = EXCLUDED.language_code, last_seen_at = NOW()`,
    [user.id, user.firstName, user.lastName ?? null, user.username ?? null, user.languageCode ?? null],
  );
  return { id: user.id, name, username: user.username };
}
