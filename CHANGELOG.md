# Changelog

## Unreleased — Core sync (2026-12-08)

### Русский
- Синхронизированы ядро Backend и общий Frontend: авторизация, сессии, 2FA, Storage, Telegram/WebApp, локализация RU/EN и сообщения API.
- Перенесены актуальные Valkey Streams/retry/DLQ, утилита восстановления consumer, пакетное чтение сессий и метрик, настройки защиты и шифрования.
- Обновлены мобильная навигация, Field, Modal, Select, DateTimePicker, таблицы и контрастность светлой темы.
- Обновлены зависимости и Docker/Nginx: DNS-переподключение, быстрый отказ upstream, gzip и кеширование ресурсов.
- Сохранена отдельная core-only схема PostgreSQL; исправлена длина Alembic version_num. Прикладные модули и закрытые конфигурации не включены.

### English
- Synced backend kernel and shared frontend: auth, sessions, 2FA, Storage, Telegram/WebApp, RU/EN localization and API errors.
- Updated Valkey Streams/retry/DLQ, consumer recovery utility, batched session and metric reads, security and encryption settings.
- Improved mobile navigation, Field, Modal, Select, DateTimePicker, tables and light-theme contrast.
- Updated dependencies and Docker/Nginx DNS recovery, fail-fast proxying, gzip and static caching.
- Preserved the separate core-only PostgreSQL migration history; fixed the Alembic version column length. Optional product modules and private configuration remain excluded.

This is a source synchronization, not a certification of the core-only deployment. Full Docker/Vite/database regression is still required.
