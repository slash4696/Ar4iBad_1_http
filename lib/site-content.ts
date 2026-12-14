import { pool } from "@/lib/db";

export type GalleryItem = {
  src: string;
  title: string;
  note: string;
  width: number;
  height: number;
};

export type SiteContent = {
  author: string;
  cities: string[];
  phone: string;
  vkUrl: string;
  instagramHandle: string;
  instagramUrl: string;
  telegramBotUrl: string;
  heroImage: string;
  heroKicker: string;
  heroLine1: string;
  heroLine2: string;
  heroLine3: string;
  heroDescription: string;
  introImage: string;
  introTitle1: string;
  introTitle2: string;
  introTitle3: string;
  aboutLead: string;
  aboutText: string;
  sessionTitle1: string;
  sessionTitle2: string;
  sessionDescription: string;
  productPrice: number;
  deliveredPhotos: number;
  gallery: GalleryItem[];
};

export const defaultSiteContent: SiteContent = {
  author: "Артур",
  cities: ["Ноябрьск", "Ханты-Мансийск", "Сургут", "Нягань", "Москва", "онлайн"],
  phone: "8 951 981-62-92",
  vkUrl: "https://vk.com/ismagiclove",
  instagramHandle: "@ismagiclover",
  instagramUrl: "https://www.instagram.com/ismagiclover/",
  telegramBotUrl: "https://t.me/Ar4iBad_bot?start=site",
  heroImage: "/images/cover-hero-ismagic.jpg",
  heroKicker: "Фотография · нейросети · обработка",
  heroLine1: "Пора на",
  heroLine2: "обложку?",
  heroLine3: "Погнали!",
  heroDescription: "Визуальные истории, в которых есть характер. От первого кадра до последнего оттенка.",
  introImage: "/images/about-feeling-ismagic.jpg",
  introTitle1: "Технологии",
  introTitle2: "создают образ.",
  introTitle3: "Чувство — кадр.",
  aboutLead: "Я соединяю фотографию, нейросети и аккуратную ручную обработку, чтобы получить не случайную картинку, а точное настроение.",
  aboutText: "Работаю с Photoshop и Lightroom: сохраняю естественность, собираю свет и цвет, добавляю детали там, где они рассказывают историю. Без одинаковых фильтров — каждый образ начинается с человека.",
  sessionTitle1: "Новый образ.",
  sessionTitle2: "Твоё лицо.",
  sessionDescription: "Нейрофотосессия по твоим фотографиям: 10 готовых кадров в выбранных локациях и ракурсах с постобработкой. Согласуем настроение и образы до начала работы.",
  productPrice: 490,
  deliveredPhotos: 10,
  gallery: [
    { src: "/images/neuro-camera.jpg", title: "Между кадрами", note: "Портрет · цифровая съёмка", width: 896, height: 1600 },
    { src: "/images/neuro-red.jpg", title: "Красный — это характер", note: "Fashion · цветовой акцент", width: 1088, height: 1472 },
    { src: "/images/neuro-daisy.jpg", title: "Тихое лето", note: "Портрет · естественный свет", width: 1088, height: 1472 },
    { src: "/images/neuro-city.jpg", title: "Город остаётся фоном", note: "Street · вечерний свет", width: 896, height: 1600 },
    { src: "/images/neuro-close.jpg", title: "Ближе к себе", note: "Beauty · портрет", width: 896, height: 1600 },
  ],
};

export async function getSiteContent(): Promise<SiteContent> {
  try {
    const result = await pool.query<{ content: Partial<SiteContent> }>(
      "SELECT content FROM site_content WHERE id = 'home' LIMIT 1",
    );
    const saved = result.rows[0]?.content;
    if (!saved) return defaultSiteContent;
    return { ...defaultSiteContent, ...saved, gallery: saved.gallery ?? defaultSiteContent.gallery };
  } catch {
    return defaultSiteContent;
  }
}
