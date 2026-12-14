"use client";

import Image from "next/image";
import { useActionState, useState, type ChangeEvent } from "react";
import { updateSiteContent, type SaveContentState } from "@/app/admin/actions";
import type { SiteContent } from "@/lib/site-content";

export default function AdminContentForm({ content }: { content: SiteContent }) {
  const [draft, setDraft] = useState(content);
  const [cities, setCities] = useState(content.cities.join(", "));
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState<string | null>(null);
  const [saveState, formAction, saving] = useActionState<SaveContentState, FormData>(updateSiteContent, {});

  function setField<K extends keyof SiteContent>(key: K, value: SiteContent[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function uploadImage(event: ChangeEvent<HTMLInputElement>, field: string, index?: number) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError("");
    const uploadKey = index === undefined ? field : `gallery-${index}`;
    setUploading(uploadKey);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/admin/media", { method: "POST", body });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Не удалось загрузить изображение.");
      if (field === "gallery" && index !== undefined) {
        const dimensions = await createImageBitmap(file);
        const { width, height } = dimensions;
        dimensions.close();
        setDraft((current) => ({ ...current, gallery: current.gallery.map((item, itemIndex) => itemIndex === index ? { ...item, src: result.url!, width, height } : item) }));
      } else {
        setDraft((current) => ({ ...current, [field]: result.url }));
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Не удалось загрузить изображение.");
    } finally {
      setUploading(null);
      event.target.value = "";
    }
  }

  const imageField = (label: string, field: "heroImage" | "introImage") => (
    <label className="cms-image-field"><span>{label}</span>
      <input name={field} value={draft[field]} onChange={(event) => setField(field, event.target.value)} required />
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadImage(event, field)} />
      <Image className="cms-preview" src={draft[field]} alt="Текущий вариант" width={640} height={360} unoptimized />
    </label>
  );

  function updateGallery(index: number, key: "src" | "title" | "note" | "width" | "height", value: string) {
    setDraft((current) => ({
      ...current,
      gallery: current.gallery.map((item, itemIndex) => itemIndex === index
        ? { ...item, [key]: key === "width" || key === "height" ? Number(value) : value }
        : item),
    }));
  }

  return (
    <form className="cms-form" action={formAction}>
      <input type="hidden" name="gallery" value={JSON.stringify(draft.gallery)} readOnly />
      <fieldset>
        <legend>Обложка и первый экран</legend>
        {imageField("Фоновое фото", "heroImage")}
        <label>Строка над заголовком<input name="heroKicker" value={draft.heroKicker} onChange={(event) => setField("heroKicker", event.target.value)} required /></label>
        <div className="cms-three-fields">
          <label>Заголовок — строка 1<input name="heroLine1" value={draft.heroLine1} onChange={(event) => setField("heroLine1", event.target.value)} required /></label>
          <label>Заголовок — строка 2<input name="heroLine2" value={draft.heroLine2} onChange={(event) => setField("heroLine2", event.target.value)} required /></label>
          <label>Заголовок — акцент<input name="heroLine3" value={draft.heroLine3} onChange={(event) => setField("heroLine3", event.target.value)} required /></label>
        </div>
        <label>Короткий текст<textarea name="heroDescription" value={draft.heroDescription} onChange={(event) => setField("heroDescription", event.target.value)} rows={2} required /></label>
      </fieldset>

      <fieldset>
        <legend>Об авторе</legend>
        {imageField("Фото блока «Чувство — кадр»", "introImage")}
        <label>Имя автора<input name="author" value={draft.author} onChange={(event) => setField("author", event.target.value)} required /></label>
        <div className="cms-three-fields">
          <label>Заголовок — строка 1<input name="introTitle1" value={draft.introTitle1} onChange={(event) => setField("introTitle1", event.target.value)} required /></label>
          <label>Заголовок — строка 2<input name="introTitle2" value={draft.introTitle2} onChange={(event) => setField("introTitle2", event.target.value)} required /></label>
          <label>Заголовок — акцент<input name="introTitle3" value={draft.introTitle3} onChange={(event) => setField("introTitle3", event.target.value)} required /></label>
        </div>
        <label>Основной текст<textarea name="aboutLead" value={draft.aboutLead} onChange={(event) => setField("aboutLead", event.target.value)} rows={3} required /></label>
        <label>Текст об авторе<textarea name="aboutText" value={draft.aboutText} onChange={(event) => setField("aboutText", event.target.value)} rows={4} required /></label>
      </fieldset>

      <fieldset>
        <legend>Продукт «Твоё лицо»</legend>
        <div className="cms-three-fields">
          <label>Заголовок — строка 1<input name="sessionTitle1" value={draft.sessionTitle1} onChange={(event) => setField("sessionTitle1", event.target.value)} required /></label>
          <label>Заголовок — строка 2<input name="sessionTitle2" value={draft.sessionTitle2} onChange={(event) => setField("sessionTitle2", event.target.value)} required /></label>
          <label>Цена, ₽<input name="productPrice" type="number" min="1" max="1000000" value={draft.productPrice} onChange={(event) => setField("productPrice", Number(event.target.value))} required /></label>
        </div>
        <label>Количество готовых фото<input name="deliveredPhotos" type="number" min="1" max="100" value={draft.deliveredPhotos} onChange={(event) => setField("deliveredPhotos", Number(event.target.value))} required /></label>
        <label>Описание<textarea name="sessionDescription" value={draft.sessionDescription} onChange={(event) => setField("sessionDescription", event.target.value)} rows={4} required /></label>
      </fieldset>

      <fieldset>
        <legend>Примеры работ · {draft.gallery.length}</legend>
        {draft.gallery.map((item, index) => (
          <div className="cms-gallery-item" key={`${index}-${item.src}`}>
            <strong>Пример {String(index + 1).padStart(2, "0")}</strong>
            <Image className="cms-preview cms-gallery-preview" src={item.src} alt={item.title} width={item.width} height={item.height} unoptimized />
            <label>Файл изображения<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadImage(event, "gallery", index)} />{uploading === `gallery-${index}` && <small>Загружаю…</small>}</label>
            <label>Путь к изображению<input value={item.src} onChange={(event) => updateGallery(index, "src", event.target.value)} required /></label>
            <label>Название<input value={item.title} onChange={(event) => updateGallery(index, "title", event.target.value)} required /></label>
            <label>Подпись<input value={item.note} onChange={(event) => updateGallery(index, "note", event.target.value)} required /></label>
            <div className="cms-two-fields">
              <label>Ширина<input type="number" min="1" value={item.width} onChange={(event) => updateGallery(index, "width", event.target.value)} required /></label>
              <label>Высота<input type="number" min="1" value={item.height} onChange={(event) => updateGallery(index, "height", event.target.value)} required /></label>
            </div>
            <button className="button button--outline" type="button" onClick={() => setDraft((current) => ({ ...current, gallery: current.gallery.filter((_, itemIndex) => itemIndex !== index) }))} disabled={draft.gallery.length <= 1}>Убрать пример</button>
          </div>
        ))}
        <button className="button button--outline" type="button" onClick={() => setDraft((current) => ({ ...current, gallery: [...current.gallery, { src: "/images/neuro-camera.jpg", title: "Новый пример", note: "Портрет · обработка", width: 896, height: 1600 }] }))} disabled={draft.gallery.length >= 30}>Добавить пример</button>
      </fieldset>

      <fieldset>
        <legend>Контакты и города</legend>
        <label>Города через запятую<input name="cities" value={cities} onChange={(event) => setCities(event.target.value)} required /></label>
        <label>Телефон<input name="phone" value={draft.phone} onChange={(event) => setField("phone", event.target.value)} required /></label>
        <label>Ссылка ВКонтакте<input name="vkUrl" type="url" value={draft.vkUrl} onChange={(event) => setField("vkUrl", event.target.value)} required /></label>
        <label>Instagram: имя<input name="instagramHandle" value={draft.instagramHandle} onChange={(event) => setField("instagramHandle", event.target.value)} required /></label>
        <label>Instagram: ссылка<input name="instagramUrl" type="url" value={draft.instagramUrl} onChange={(event) => setField("instagramUrl", event.target.value)} required /></label>
        <label>Ссылка Telegram-бота<input name="telegramBotUrl" type="url" value={draft.telegramBotUrl} onChange={(event) => setField("telegramBotUrl", event.target.value)} required /></label>
      </fieldset>

      {uploadError && <p className="auth-error" role="alert">{uploadError}</p>}
      {saveState.error && <p className="auth-error" role="alert">{saveState.error}</p>}
      {saveState.success && <p className="auth-success" role="status">{saveState.success}</p>}
      <button className="button button--lime" type="submit" disabled={saving}>{saving ? "Сохраняю…" : "Сохранить изменения"} <span aria-hidden="true">↗</span></button>
      <p className="cms-note">Фото загружаются на сервер сайта. После сохранения главная страница обновится сразу.</p>
    </form>
  );
}
