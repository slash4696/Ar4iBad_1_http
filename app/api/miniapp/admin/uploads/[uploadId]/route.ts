import { downloadPhoto } from "@/lib/yandex-disk";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getTelegramUserFromRequest, isTelegramAdmin, telegramErrorResponse, TelegramAuthError } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mediaTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  try {
    const user = getTelegramUserFromRequest(request);
    if (!isTelegramAdmin(user.id)) throw new TelegramAuthError("Доступ только владельцу сайта.", 403);
    const { uploadId } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uploadId)) {
      return new NextResponse("Not found", { status: 404 });
    }

    const { rows } = await pool.query<{ storage_key: string; content_type: string; size_bytes: string; photo_data: Buffer | null }>(
      "SELECT storage_key, content_type, size_bytes, photo_data FROM telegram_uploads WHERE id = $1 LIMIT 1",
      [uploadId],
    );
    const asset = rows[0];
    if (!asset) return new NextResponse("Not found", { status: 404 });
    let bytes: Uint8Array;
    if (asset.storage_key.startsWith("yadisk:")) {
      bytes = await downloadPhoto(asset.storage_key, Number(asset.size_bytes));
    } else {
      if (!/^\d{1,20}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(asset.storage_key)) {
        return new NextResponse("Not found", { status: 404 });
      }
      const root = path.resolve(process.env.PRIVATE_MEDIA_DIR || path.join(process.cwd(), "uploads", "telegram"));
      const filename = path.resolve(root, ...asset.storage_key.split("/"));
      if (!filename.startsWith(root + path.sep)) return new NextResponse("Not found", { status: 404 });
      bytes = asset.photo_data ?? await readFile(filename);
    }
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mediaTypes[asset.storage_key.split(".").at(-1)?.toLowerCase() ?? ""] ?? asset.content_type,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Disposition": "inline; filename=telegram-upload",
      },
    });
  } catch (error) {
    if (error instanceof TelegramAuthError) return telegramErrorResponse(error);
    return new NextResponse("Not found", { status: 404 });
  }
}
