<div align="center">
  <img src="./slime.gif" alt="Slime Core" width="104" height="104">

  # Slime Core 1.0

  **Открытое ядро для управления пользователями, доступом, безопасностью и системными событиями.**

  [![Version](https://img.shields.io/badge/version-1.0.0-2ea44f)](#)
  [![License](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE.md)
  [![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)](#)
  [![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111)](#)
  [![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](#)
  [![Valkey](https://img.shields.io/badge/Valkey-8.1-C9284D)](#)
</div>

---

## О проекте

**Slime Core** — самостоятельное open-source ядро платформы Slime. Оно предоставляет готовую административную панель и backend для базовых задач, которые нужны большинству внутренних сервисов и B2B-систем:

- авторизация и обновление сессий;
- пользователи, роли и древовидная иерархия ролей;
- флаги доступа и проверка разрешений;
- двухфакторная аутентификация;
- доверенные устройства и активные сессии;
- защищённое хранение credentials;
- rate limiting, whitelist и временная блокировка IP;
- системные оповещения и уведомления;
- метрики и операционная история;
- наблюдение за Valkey Streams и DLQ;
- адаптивный административный интерфейс.

Это **core-only редакция**.

## Возможности

| Область | Что доступно |
|---|---|
| Доступ | JWT access/refresh tokens, роли, флаги и permission cache |
| Безопасность | 2FA, доверенные устройства, управление сессиями, rate limits |
| Администрирование | Пользователи, роли, иерархия ролей, whitelist и credentials |
| Наблюдаемость | Метрики, алерты, ClickHouse и состояние Valkey Streams |
| Интерфейс | React-панель, единая навигация и адаптивная тема |
| Развёртывание | Docker Compose, локальный nginx и постоянные volumes |

## Архитектура

```mermaid
flowchart LR
    U[Браузер] --> N[nginx :80]
    N --> F[React frontend]
    N --> B[FastAPI backend :8000]

    B --> P[(PostgreSQL)]
    B --> V[(Valkey)]
    B --> C[(ClickHouse)]

    V --> AW[Alerts worker]
    V --> MW[Metrics worker]
    V --> NW[Notification worker]

    AW --> P
    MW --> C
    NW --> V
```

Внешней точкой входа является nginx. Он отдаёт frontend и проксирует `/api/v1`, `/docs`, `/redoc` и OpenAPI-схему в backend.

## Технологии

| Слой | Технологии |
|---|---|
| Backend | Python 3.13, FastAPI, SQLAlchemy, Alembic |
| Frontend | React 19, Vite, React Router, Recharts |
| Основная БД | PostgreSQL 17 |
| Кэш и очереди | Valkey 8.1 |
| Метрики | ClickHouse |
| Reverse proxy | nginx |
| Запуск | Docker Compose |

## Быстрый запуск

### Требования

Установите:

- Docker Desktop или Docker Engine;
- Docker Compose v2;
- Git — только если клонируете репозиторий.

### 1. Получите проект

```text
git clone <URL_РЕПОЗИТОРИЯ>
cd slime
```

При работе с уже скачанным архивом просто откройте терминал в корне проекта.

### 2. Подготовьте конфигурацию

Для локального запуска ничего менять не требуется: Docker Compose читает `.env.example` напрямую.

Для собственных значений создайте `.env`:

```text
cp .env.example .env
```

В Windows PowerShell:

```text
Copy-Item .env.example .env
```

После создания `.env` измените в нём:

```text
SLIME_ENV_FILE=.env
```

### 3. Соберите и запустите сервисы

```text
docker compose up -d --build
```

### 4. Примените миграции

```text
docker compose exec backend alembic upgrade head
```

### 5. Создайте системные данные и администратора

```text
docker compose exec backend python -m app.seed
```

При первом seed создаётся локальный администратор:

```text
Логин: admin
Пароль: admin
```

> Сразу смените пароль после первого входа. Эти данные предназначены только для локального запуска.

### 6. Откройте приложение

| Назначение | Адрес |
|---|---|
| Веб-интерфейс | `http://localhost` |
| Swagger UI | `http://localhost/docs` |
| OpenAPI JSON | `http://localhost/openapi.json` |

Если порт `80` занят, измените `NGINX_HTTP_PORT` в `.env`, например:

```text
NGINX_HTTP_PORT=8080
```

После этого интерфейс будет доступен по адресу `http://localhost:8080`.

## Основные команды

### Посмотреть состояние контейнеров

```text
docker compose ps
```

### Смотреть общие логи

```text
docker compose logs -f
```

### Смотреть логи backend

```text
docker compose logs -f backend
```

### Повторно применить миграции

```text
docker compose exec backend alembic upgrade head
```

### Повторно синхронизировать флаги и системные данные

```text
docker compose exec backend python -m app.seed
```

Seed не сбрасывает пароль уже существующего администратора.

### Перезапустить проект

```text
docker compose restart
```

### Остановить проект

```text
docker compose down
```

### Полностью удалить локальные данные

```text
docker compose down -v
```

> Команда с `-v` удаляет PostgreSQL, Valkey и ClickHouse volumes. Восстановить эти данные после удаления нельзя.

## Конфигурация

Все доступные параметры описаны в [`.env.example`](.env.example). Основные группы:

| Группа | Примеры параметров |
|---|---|
| Приложение | `APP_NAME`, `APP_VERSION`, `DEBUG`, `ENVIRONMENT` |
| Сеть | `NGINX_HTTP_PORT`, `FRONTEND_URL`, `PUBLIC_BASE_URL`, `CORS_ORIGINS` |
| PostgreSQL | `POSTGRES_HOST`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` |
| Valkey | `VALKEY_URL`, `VALKEY_PREFIX`, параметры Streams и DLQ |
| Авторизация | `SECRET_KEY`, сроки access/refresh token |
| Безопасность | rate limits, trusted-device cookies, 2FA lock settings |
| ClickHouse | подключение, база метрик и TTL |
| Брендинг | `VITE_BRANDING_*` |

### Минимум перед внешним развёртыванием

Обязательно измените:

```text
DEBUG=false
ENVIRONMENT=production
SECRET_KEY=<длинный случайный секрет>
POSTGRES_PASSWORD=<надёжный пароль>
CLICKHOUSE_PASSWORD=<надёжный пароль>
TRUSTED_DEVICE_COOKIE_SECURE=true
```

Также настройте реальные `FRONTEND_URL`, `PUBLIC_BASE_URL`, `CORS_ORIGINS`, TLS и внешний reverse proxy.

## Сервисы Docker Compose

| Сервис | Назначение |
|---|---|
| `nginx` | Единая локальная точка входа |
| `frontend` | Production-сборка React |
| `backend` | FastAPI API |
| `db` | PostgreSQL |
| `valkey` | Кэш, rate limits, очереди и Streams |
| `clickhouse` | Метрики и операционная история |
| `alerts-worker` | Проверка правил системных оповещений |
| `metrics-worker` | Обработка очереди метрик |
| `notification-worker` | Обработка системных уведомлений |

## Структура репозитория

```text
slime-core-v1/
├── backend/                 # FastAPI, модели, API, workers и Alembic
│   ├── alembic/             # Миграции PostgreSQL
│   └── app/
│       ├── api/             # HTTP API
│       ├── core/            # Конфигурация и инфраструктура
│       ├── models/          # SQLAlchemy-модели
│       ├── modules/core/    # Единственный продуктовый модуль
│       └── services/        # Бизнес-логика ядра
├── frontend/                # React/Vite административный интерфейс
│   └── src/
│       ├── app/             # Router, auth и общие страницы
│       ├── modules/core/    # Страницы и компоненты ядра
│       ├── shared/          # Общие UI-компоненты и API-клиент
│       └── widgets/         # Компоновка приложения
├── nginx/                   # Локальный reverse proxy
├── .env.example             # Полный пример конфигурации
├── docker-compose.yml       # Локальное окружение
└── LICENSE.md               # MIT License
```

## API и здоровье сервисов

API имеет базовый префикс:

```text
/api/v1
```

Интерактивная документация создаётся FastAPI автоматически и доступна на `/docs`.

Для первоначальной диагностики используйте:

```text
docker compose ps
docker compose logs --tail=100 backend
docker compose logs --tail=100 db
docker compose logs --tail=100 valkey
docker compose logs --tail=100 clickhouse
```

## Разработка без общего nginx

Frontend можно запустить отдельно:

```text
cd frontend
npm install
npm run dev
```

Backend можно запустить отдельно после подготовки Python-окружения и доступных PostgreSQL, Valkey и ClickHouse:

```text
cd backend
python -m venv .venv
```

Linux/macOS:

```text
source .venv/bin/activate
```

Windows PowerShell:

```text
.\.venv\Scripts\Activate.ps1
```

Затем:

```text
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

Для первого знакомства рекомендуется запуск через Docker Compose: он поднимает все необходимые зависимости и workers одной командой.

## Лицензия

Slime Core 1.0 распространяется по лицензии [MIT](LICENSE.md). Вы можете использовать, изменять и распространять ядро, в том числе в коммерческих проектах, при сохранении copyright-уведомления и текста лицензии.

```text
Copyright (c) 2026 Omar Akhmetov
```
<img src="./frontend/src/assets/slime-logo.svg" alt="Slime Core" width="104" height="104">
