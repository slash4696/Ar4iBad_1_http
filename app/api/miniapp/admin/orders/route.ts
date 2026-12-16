import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, isTelegramAdmin, readBoundedRequest, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function requireAdmin(request: Request) {
  const user = getTelegramUserFromRequest(request);
  if (!isTelegramAdmin(user.id)) throw new TelegramAuthError("Доступ только владельцу сайта.", 403);
}

export async function GET(request: Request) {
  try {
    requireAdmin(request);
    const { rows } = await pool.query(
      `SELECT o.id::text, o.telegram_id::text AS "telegramId", o.wishes,
         o.price_rub AS "priceRub", o.price_stars AS "priceStars", o.photo_count AS "photoCount", o.status,
         o.created_at AS "createdAt", u.first_name AS "firstName", u.last_name AS "lastName",
         u.username, COALESCE(json_agg(json_build_object('id', p.id::text, 'contentType', p.content_type))
           FILTER (WHERE p.id IS NOT NULL), '[]'::json) AS photos
       FROM telegram_orders o
       JOIN telegram_users u ON u.telegram_id = o.telegram_id
       LEFT JOIN telegram_uploads p ON p.order_id = o.id
       GROUP BY o.id, u.telegram_id
       ORDER BY o.created_at DESC
       LIMIT 100`,
    );
    return NextResponse.json({ orders: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return telegramErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    requireAdmin(request);
    let payload: { orderId?: unknown; action?: unknown };
    try {
      const boundedRequest = await readBoundedRequest(request, 1024);
      payload = await boundedRequest.json() as typeof payload;
    } catch (error) {
      if (error instanceof TelegramAuthError) throw error;
      throw new TelegramAuthError("Не удалось прочитать действие.", 400);
    }
    if (typeof payload.orderId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.orderId)) {
      throw new TelegramAuthError("Некорректный номер заказа.", 400);
    }
    if (payload.action !== "confirm" && payload.action !== "cancel") {
      throw new TelegramAuthError("Выберите подтверждение или отмену.", 400);
    }

    const targetStatus = payload.action === "confirm" ? "awaiting_payment" : "cancelled";
    const allowedStatuses = payload.action === "confirm" ? ["awaiting_confirmation"] : ["awaiting_confirmation", "awaiting_payment"];
    const result = await pool.query<{ id: string; status: string }>(
      `UPDATE telegram_orders SET status = $1, updated_at = NOW()
       WHERE id = $2 AND status = ANY($3::text[]) AND (checkout_id IS NULL OR checkout_at < now()-interval '15 minutes')
       RETURNING id::text, status`,
      [targetStatus, payload.orderId, allowedStatuses],
    );
    if (!result.rowCount) throw new TelegramAuthError("Заказ уже обработан или не найден.", 409);
    return NextResponse.json({ order: result.rows[0], paymentEnabled: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return telegramErrorResponse(error);
  }
}
