"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { assertServerConfiguration, pool } from "@/lib/db";
import { defaultSiteContent, type GalleryItem } from "@/lib/site-content";

const text = (formData: FormData, name: string, fallback: string, maxLength = 600) => {
  const value = String(formData.get(name) ?? fallback).trim();
  if (value.length > maxLength) throw new Error(`Поле ${name} слишком длинное.`);
  return value;
};

const imagePath = (value: string) => /^\/(?:images|api\/media)\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(value);

export type SaveContentState = { error?: string; success?: string };

export async function updateSiteContent(_previous: SaveContentState, formData: FormData): Promise<SaveContentState> {
  let session;
  try {
    assertServerConfiguration();
    session = await auth.api.getSession({ headers: await headers() });
  } catch {
    return { error: "Не удалось подключиться к базе. Проверьте настройки сайта и попробуйте снова." };
  }
  if (!session) redirect("/auth?next=/admin");
  if (session.user.role !== "admin") redirect("/");

  try {
  let gallery: GalleryItem[];
  try {
    gallery = JSON.parse(String(formData.get("gallery") ?? "[]")) as GalleryItem[];
  } catch {
    throw new Error("Не удалось прочитать список примеров.");
  }
  if (!Array.isArray(gallery) || gallery.length < 1 || gallery.length > 30) {
    throw new Error("В галерее должен быть хотя бы один пример, максимум — 30.");
  }
  for (const item of gallery) {
    if (!item || !imagePath(item.src) || !String(item.title).trim() || !String(item.note).trim()) {
      throw new Error("Проверьте фото, название и подпись каждого примера.");
    }
    if (!Number.isInteger(Number(item.width)) || !Number.isInteger(Number(item.height)) || Number(item.width) < 1 || Number(item.height) < 1) {
      throw new Error("Для каждого фото нужны корректные ширина и высота.");
    }
  }

  const cities = text(formData, "cities", defaultSiteContent.cities.join(", "), 500)
    .split(",").map((city) => city.trim()).filter(Boolean).slice(0, 20);
  if (cities.length === 0) throw new Error("Добавьте хотя бы один город.");

  const content = {
    ...defaultSiteContent,
    author: text(formData, "author", defaultSiteContent.author, 100),
    cities,
    phone: text(formData, "phone", defaultSiteContent.phone, 40),
    vkUrl: text(formData, "vkUrl", defaultSiteContent.vkUrl, 240),
    instagramHandle: text(formData, "instagramHandle", defaultSiteContent.instagramHandle, 80),
    instagramUrl: text(formData, "instagramUrl", defaultSiteContent.instagramUrl, 240),
    telegramBotUrl: text(formData, "telegramBotUrl", defaultSiteContent.telegramBotUrl, 240),
    heroImage: text(formData, "heroImage", defaultSiteContent.heroImage, 240),
    heroKicker: text(formData, "heroKicker", defaultSiteContent.heroKicker, 120),
    heroLine1: text(formData, "heroLine1", defaultSiteContent.heroLine1, 80),
    heroLine2: text(formData, "heroLine2", defaultSiteContent.heroLine2, 80),
    heroLine3: text(formData, "heroLine3", defaultSiteContent.heroLine3, 80),
    heroDescription: text(formData, "heroDescription", defaultSiteContent.heroDescription, 300),
    introImage: text(formData, "introImage", defaultSiteContent.introImage, 240),
    introTitle1: text(formData, "introTitle1", defaultSiteContent.introTitle1, 80),
    introTitle2: text(formData, "introTitle2", defaultSiteContent.introTitle2, 80),
    introTitle3: text(formData, "introTitle3", defaultSiteContent.introTitle3, 80),
    aboutLead: text(formData, "aboutLead", defaultSiteContent.aboutLead, 400),
    aboutText: text(formData, "aboutText", defaultSiteContent.aboutText, 800),
    sessionTitle1: text(formData, "sessionTitle1", defaultSiteContent.sessionTitle1, 80),
    sessionTitle2: text(formData, "sessionTitle2", defaultSiteContent.sessionTitle2, 80),
    sessionDescription: text(formData, "sessionDescription", defaultSiteContent.sessionDescription, 800),
    productPrice: Number(formData.get("productPrice")),
    deliveredPhotos: Number(formData.get("deliveredPhotos")),
    gallery: gallery.map((item) => ({ ...item, title: String(item.title).trim(), note: String(item.note).trim(), width: Number(item.width), height: Number(item.height) })),
  };

  for (const path of [content.heroImage, content.introImage, ...content.gallery.map((item) => item.src)]) {
    if (!imagePath(path)) throw new Error("Выберите изображение из сайта или загрузите файл через панель.");
  }
  for (const url of [content.vkUrl, content.instagramUrl, content.telegramBotUrl]) {
    if (!/^https:\/\//.test(url)) throw new Error("Ссылки на соцсети и бота должны начинаться с https://.");
  }
  if (!Number.isInteger(content.productPrice) || content.productPrice < 1 || content.productPrice > 1_000_000) throw new Error("Проверьте цену продукта.");
  if (!Number.isInteger(content.deliveredPhotos) || content.deliveredPhotos < 1 || content.deliveredPhotos > 100) throw new Error("Проверьте количество фотографий.");

  await pool.query(
    `INSERT INTO site_content (id, content, updated_at) VALUES ('home', $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()`,
    [JSON.stringify(content)],
  );
  revalidatePath("/");
  revalidatePath("/admin");
  return { success: "Изменения сохранены." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Не удалось сохранить изменения." };
  }
}
