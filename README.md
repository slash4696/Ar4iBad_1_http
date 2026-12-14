# ISMAGIC Ar4i Frame
Портфолио ведёт посетителя в @Ar4iBad_bot. В Telegram кнопка «Оформить заказ» открывает /miniapp. Клиент прикладывает исходные фото, владелец проверяет заказ через Telegram. Вход в админку сайта удалён. Платежи отключены.

## Запуск
Для запуска через Compose заполните .env по .env.example. Для заказов нужны PostgreSQL, TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_ID и постоянный том uploads. Токен и ID указываются на сервере. Приложение запускается командой docker compose up -d --build. Завершите HTTPS на обратном прокси, который пропускает загрузки до 32 МиБ.
После проверки HTTPS укажите в .env TELEGRAM_MINI_APP_URL с полным адресом страницы /miniapp и пересоздайте web с обновлённым окружением. Команда docker compose exec web node scripts/configure-bot.mjs назначает и проверяет кнопку меню бота. Существующий webhook или polling продолжает обслуживать сообщения.