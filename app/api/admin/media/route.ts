import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";

const maxUploadBytes = 12 * 1024 * 1024;

function getImageExtension(type: string, bytes: Uint8Array): string | null {
  if (type === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (type === "image/png" && bytes.subarray(0, 8).join(",") === "137,80,78,71,13,10,26,10") return "png";
  if (type === "image/webp" && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "webp";
  return null;
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Доступ запрещён." }, { status: 403 });

  const contentLength = request.headers.get("content-length");
  const length = Number(contentLength);
  if (!contentLength || !Number.isSafeInteger(length) || length < 1) {
    return NextResponse.json({ error: "Сервер не получил размер загрузки. Повторите отправку файла." }, { status: 411 });
  }
  if (length > maxUploadBytes + 64 * 1024) return NextResponse.json({ error: "Файл больше 12 МБ." }, { status: 413 });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать файл." }, { status: 400 });
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size < 1 || file.size > maxUploadBytes) {
    return NextResponse.json({ error: "Выберите изображение до 12 МБ." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = getImageExtension(file.type, bytes);
  if (!extension) return NextResponse.json({ error: "Поддерживаются JPEG, PNG и WebP." }, { status: 415 });

  const filename = `${randomUUID()}.${extension}`;
  const directory = process.env.MEDIA_DIR || path.join(process.cwd(), "uploads");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, filename), bytes, { flag: "wx" });
  return NextResponse.json({ url: `/api/media/${filename}` }, { status: 201 });
}
