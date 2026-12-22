"use client";
import {WebOrder} from "./WebOrder";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { site } from "@/lib/site";
import BrandLink from "@/components/BrandLink";
import type { SiteContent } from "@/lib/site-content";

export default function PortfolioExperience({ content }: { content: SiteContent }) {
  const gallery = content.gallery;
  const [menuOpen, setMenuOpen] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [sessionSlide, setSessionSlide] = useState(0);
  const sessionIndex = sessionSlide % gallery.length;

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((node) => node.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (lightbox === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
      if (event.key === "ArrowRight") setLightbox((current) => current === null ? 0 : (current + 1) % gallery.length);
      if (event.key === "ArrowLeft") setLightbox((current) => current === null ? gallery.length - 1 : (current - 1 + gallery.length) % gallery.length);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gallery.length, lightbox]);

  const closeMenu = () => setMenuOpen(false);
  const activeIndex = lightbox === null ? null : lightbox % gallery.length;
  const activeImage = activeIndex === null ? null : gallery[activeIndex];
  const sessionImage = gallery[sessionIndex];

  return (
    <main>
      <header className="site-header">
        <BrandLink href="#top" />
        <button className="menu-toggle" aria-expanded={menuOpen} aria-label="Открыть меню" onClick={() => setMenuOpen((open) => !open)}>
          <span /><span />
        </button>
        <nav className={menuOpen ? "main-nav is-open" : "main-nav"} aria-label="Главная навигация">
          <a href="#about" onClick={closeMenu}>Автор</a>
          <a href="#work" onClick={closeMenu}>Работы</a>
          <a href="#session" onClick={closeMenu}>Нейрофотосессии</a>
          <a href="#order" onClick={closeMenu}>Заказать</a>
        </nav>
        <a className="header-cta" href={content.telegramBotUrl} target="_blank" rel="noreferrer">Открыть Telegram <span aria-hidden="true">↗</span></a>
      </header>

      <section className="hero" id="top" aria-labelledby="hero-title" style={{ "--hero-image": `url("${content.heroImage}")` } as CSSProperties}>
        <Image
          className="hero-image"
          src={content.heroImage}
          alt="Артур в студии фотографии и цифровой обработки"
          fill
          priority
          sizes="100vw"
          unoptimized
        />
        <div className="hero-blur-layer" aria-hidden="true" />
        <div className="hero-shade" />
        <div className="hero-grain" />
        <div className="hero-copy">
          <p className="hero-kicker"><span className="signal-dot" /> {content.cities[0]} · {content.heroKicker}</p>
          <h1 id="hero-title">{content.heroLine1}<br />{content.heroLine2}<br /><em>{content.heroLine3}</em></h1>
          <div className="hero-bottom">
            <p>{content.heroDescription}</p>
            <a className="circle-link" href="#work" aria-label="Перейти к работам"><span>↓</span></a>
          </div>
        </div>
        <span className="hero-side-note">Авторское портфолио / 2026</span>
      </section>

      <section className="intro section-shell" id="about">
        <div className="section-index reveal"><span>01</span><span className="index-rule" /> Об авторе</div>
        <div className="intro-grid">
          <h2 className="intro-title reveal">{content.introTitle1}<br />{content.introTitle2}<br /><span>{content.introTitle3}</span></h2>
          <div className="intro-copy reveal">
            <p className="large-copy">{content.aboutLead}</p>
            <p>Я — {content.author}, фотограф и автор ISMAGIC Ar4i Frame. {content.aboutText}</p>
            <div className="craft-list" aria-label="Инструменты">
              <span>Фотография</span><span>AI-генерация</span><span>Photoshop</span><span>Lightroom</span>
            </div>
          </div>
        </div>
        <div className="portrait-strip reveal">
          <Image src={content.introImage} alt="Фотограф за работой с коллекцией портретных снимков" fill sizes="(max-width: 700px) 100vw, 46vw" unoptimized />
          <span className="portrait-caption">За каждым изображением<br />стоит человеческий взгляд.</span>
        </div>
      </section>

      <section className="work-section" id="work">
        <div className="section-shell">
          <div className="section-index section-index--light reveal"><span>02</span><span className="index-rule" /> Выбранные работы</div>
          <div className="work-heading reveal">
            <h2>Разные образы.<br /><span>Один человек.</span></h2>
            <p>Нажмите на работу, чтобы рассмотреть её ближе. Понравившийся пример можно скачать.</p>
          </div>
          <div className="gallery-grid">
            {gallery.map((item, index) => (
              <article className="gallery-card reveal" key={item.src}>
                <button className="gallery-open" type="button" onClick={() => setLightbox(index)} aria-label={`Посмотреть: ${item.title}`}>
                  <Image src={item.src} alt={item.title} width={item.width} height={item.height} sizes="(max-width: 700px) 50vw, (max-width: 1020px) 33vw, 20vw" unoptimized />
                  <span className="gallery-zoom" aria-hidden="true">↗</span>
                  <span className="gallery-caption"><strong>{item.title}</strong><small>{item.note}</small></span>
                </button>
                <a className="download-sample" href={item.src} download aria-label={`Скачать пример «${item.title}»`}>Скачать пример <span aria-hidden="true">↓</span></a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="session-section section-shell" id="session">
        <div className="section-index reveal"><span>03</span><span className="index-rule" /> Нейрофотосессия</div>
        <div className="session-grid">
          <div className="session-copy reveal">
            <p className="session-label"><span className="signal-dot" /> Первый продукт</p>
            <h2>{content.sessionTitle1}<br /><em>{content.sessionTitle2}</em></h2>
            <p className="session-description">{content.sessionDescription} Стоимость — {site.service.priceStars} Telegram Stars.</p>
            <ul className="session-details">
              <li><span>01</span> Обсудим образ и настроение</li>
              <li><span>02</span> Согласуем локации и ракурсы</li>
              <li><span>03</span> Подготовлю {content.deliveredPhotos} кадров с обработкой</li>
            </ul>
            <a className="button button--lime" href={content.telegramBotUrl} target="_blank" rel="noreferrer">Продолжить в Telegram <span aria-hidden="true">↗</span></a>
            <p className="fine-print">Напиши боту, чтобы обсудить заказ. Загрузка фото и онлайн-оплата появятся после запуска мини-приложения.</p>
          </div>
          <div className="session-photo reveal">
            <Image src={sessionImage.src} alt={`Пример нейрофотосессии: ${sessionImage.title.toLowerCase()}`} fill sizes="(max-width: 800px) 100vw, 44vw" unoptimized style={{ objectFit: "contain" }} />
            <span className="photo-stamp">ПРИМЕР<br /><b>{String(sessionIndex + 1).padStart(2, "0")} / {String(gallery.length).padStart(2, "0")}</b></span>
            <p className="photo-caption">Образ начинается<br />с твоего взгляда.</p>
            <div className="session-slider-controls" aria-label="Примеры нейрофотосессии">
              <button type="button" onClick={() => setSessionSlide((sessionIndex - 1 + gallery.length) % gallery.length)} aria-label="Предыдущий пример">←</button>
              <div className="session-slider-dots">
                {gallery.map((item, index) => <button key={item.src} type="button" className={index === sessionIndex ? "is-active" : ""} onClick={() => setSessionSlide(index)} aria-label={`Пример ${index + 1} из ${gallery.length}`} aria-current={index === sessionIndex ? "true" : undefined} />)}
              </div>
              <button type="button" onClick={() => setSessionSlide((sessionIndex + 1) % gallery.length)} aria-label="Следующий пример">→</button>
            </div>
          </div>
        </div>
        <div className="marquee" aria-hidden="true"><div className="marquee-track">ОБРАЗ · СВЕТ · ХАРАКТЕР · ОБРАЗ · СВЕТ · ХАРАКТЕР ·&nbsp;</div></div>
      </section>

      <section className="order-section" id="order" aria-label="Заказ нейрофотосессии">
        <div className="section-shell bot-cta">
          {process.env.NEXT_PUBLIC_WEB_ORDERS==="1" && <WebOrder/>}
          <a className="button button--lime" href={content.telegramBotUrl} target="_blank" rel="noopener noreferrer">Оставить заявку и отправить фото в Telegram <span aria-hidden="true">↗</span></a>
        </div>
      </section>

      <footer className="site-footer">
        <BrandLink href="#top" />
        <p>Фотография и нейрофотосессии<br />{content.cities.join(" · ")}</p>
        <nav aria-label="Контакты и ссылки">
          <a href={content.vkUrl} target="_blank" rel="noreferrer"><svg className="social-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.3 7.2h3.1c.2 4.1 1.9 5.8 3.2 6.2V7.2h2.9v3.5c1.3-.2 2.7-1.8 3.2-3.5h2.9a8.2 8.2 0 0 1-2.9 4.8c1.2.6 2.8 2.1 3.7 4.8h-3.2c-.6-1.6-2.1-3.1-3.7-3.3v3.3h-.4c-5.1 0-8-3.5-8.8-9.6Z" /></svg>ВКонтакте ↗</a>
          <a href={content.instagramUrl} target="_blank" rel="noreferrer"><svg className="social-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="17.7" cy="6.6" r="1.1" fill="currentColor"/></svg>{content.instagramHandle}<sup>*</sup> ↗</a>
          <a href={`tel:${content.phone.replace(/[^+\d]/g, "")}`}>тел: {content.phone}</a>
          <Link href="/privacy">Политика данных</Link>
        </nav>
        <small className="social-disclaimer">* Instagram принадлежит Meta Platforms Inc., признанной экстремистской организацией, деятельность которой запрещена в России.</small>
        <span className="copyright">© 2026</span>
      </footer>

      {activeImage && lightbox !== null && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Работа: ${activeImage.title}`} onClick={() => setLightbox(null)}>
          <button className="lightbox-close" onClick={() => setLightbox(null)} aria-label="Закрыть просмотр">×</button>
          <button className="lightbox-prev" onClick={(event) => { event.stopPropagation(); setLightbox((lightbox - 1 + gallery.length) % gallery.length); }} aria-label="Предыдущая работа">←</button>
          <div className="lightbox-image" onClick={(event) => event.stopPropagation()}>
            <Image src={activeImage.src} alt={activeImage.title} fill sizes="90vw" unoptimized />
          </div>
          <div className="lightbox-info"><span>{activeImage.title}</span><a href={activeImage.src} download>Скачать пример ↓</a></div>
          <button className="lightbox-next" onClick={(event) => { event.stopPropagation(); setLightbox((lightbox + 1) % gallery.length); }} aria-label="Следующая работа">→</button>
        </div>
      )}
    </main>
  );
}
