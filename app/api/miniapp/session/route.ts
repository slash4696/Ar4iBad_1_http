import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, isTelegramAdmin, saveTelegramUser, telegramErrorResponse } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = getTelegramUserFromRequest(request);
    const profile = await saveTelegramUser(pool, user);
    return NextResponse.json(
      {
        user: { ...profile, telegramId: user.id },
        isAdmin: isTelegramAdmin(user.id),
        adminConfigured: Boolean(process.env.TELEGRAM_ADMIN_ID && /^\d+$/.test(process.env.TELEGRAM_ADMIN_ID)),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return telegramErrorResponse(error);
  }
}
