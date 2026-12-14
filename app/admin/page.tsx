import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AdminContentForm from "@/components/AdminContentForm";
import BrandLink from "@/components/BrandLink";
import ServiceNotice from "@/components/ServiceNotice";
import SignOutButton from "@/components/SignOutButton";
import { auth } from "@/lib/auth";
import { assertServerConfiguration, pool } from "@/lib/db";
import { getSiteContent } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  let session;
  try {
    assertServerConfiguration();
    session = await auth.api.getSession({ headers: await headers() });
  } catch {
    return <ServiceNotice title="Админ-панель пока не подключена.">Для входа и сохранения изменений нужна PostgreSQL-база.</ServiceNotice>;
  }
  if (!session) redirect("/auth?next=/admin");
  if (session.user.role !== "admin") redirect("/");

  let contentTableReady = false;
  let contentDatabaseAvailable = true;
  try {
    const result = await pool.query<{ table_name: string | null }>("SELECT to_regclass('public.site_content') AS table_name");
    contentTableReady = Boolean(result.rows[0]?.table_name);
  } catch {
    contentDatabaseAvailable = false;
  }
  if (!contentDatabaseAvailable) return <ServiceNotice title="База сайта недоступна.">Проверьте подключение PostgreSQL и настройки сервера.</ServiceNotice>;
  if (!contentTableReady) return <ServiceNotice title="Подготовьте базу сайта.">Таблица контента ещё не создана. Запустите миграцию базы и обновите страницу.</ServiceNotice>;

  const content = await getSiteContent();
  return (
    <main className="dashboard-screen admin-screen">
      <header className="dashboard-header">
        <BrandLink />
        <div><Link href="/">На сайт ↗</Link><SignOutButton /></div>
      </header>
      <section className="dashboard-panel admin-content-panel">
        <p className="session-label"><span className="signal-dot" /> Закрытый доступ</p>
        <h1>Контент сайта</h1>
        <p className="dashboard-email">{session.user.email}</p>
        <p className="admin-intro">Здесь меняются фотографии, примеры работ, контакты, города и тексты главной страницы.</p>
        <AdminContentForm content={content} />
      </section>
    </main>
  );
}
