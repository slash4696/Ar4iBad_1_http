import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const mediaTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const match = /^([0-9a-f-]{36})\.(jpg|png|webp)$/i.exec(filename);
  if (!match) return new NextResponse("Not found", { status: 404 });
  const directory = process.env.MEDIA_DIR || path.join(process.cwd(), "uploads");
  try {
    const bytes = await readFile(path.join(directory, filename));
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": mediaTypes[match[2].toLowerCase()],
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
