"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import BrandLink from "@/components/BrandLink";

export default function AuthForm({ databaseReady }: { databaseReady: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) throw new Error(result.error.message || "Не удалось войти.");
      const requestedPath = new URLSearchParams(window.location.search).get("next");
      const destination = requestedPath?.startsWith("/") && !requestedPath.startsWith("//")
        ? requestedPath
        : "/admin";
      router.replace(destination);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      const normalized = detail.toLowerCase();
      setError(
        /database|connection refused|econnrefused|failed to fetch|networkerror|internal server error|api_error/.test(normalized)
          ? "Вход администратора пока недоступен: проверьте подключение PostgreSQL и миграции. Публичная регистрация на сайте отключена."
          : detail || "Не удалось выполнить действие.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <BrandLink className="wordmark auth-wordmark" />
      <div className="auth-panel">
        <Link className="back-link" href="/">← На главную</Link>
        <p className="session-label"><span className="signal-dot" /> Закрытый доступ</p>
        <h1>Вход в админ-панель</h1>
        <p className="auth-intro">Панель доступна только владельцу сайта.</p>
        {!databaseReady && <p className="auth-error" role="status">Вход пока не подключён: база данных сайта не запущена или ещё не настроена. После подключения PostgreSQL примените миграции и создайте администратора командой <code>pnpm admin:create</code>. Публичной регистрации нет.</p>}
        <form className="auth-form" onSubmit={submit}>
          <label>Электронная почта<input name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></label>
          <label>Пароль<input name="password" type="password" autoComplete="current-password" minLength={10} required placeholder="Пароль администратора" /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button button--lime form-submit" disabled={busy}>{busy ? "Подожди…" : "Войти"}<span aria-hidden="true">↗</span></button>
        </form>
      </div>
      <span className="auth-orbit" aria-hidden="true" />
    </main>
  );
}
