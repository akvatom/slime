<div align="center">
  <img src="./slime.gif" alt="Slime Core" width="104" height="104">

  # Slime Core

  **Open kernel for users, access control, security, Employee WebApp, storage and platform operations.**

  [Русский](#русский) · [English](#english)

  [![License](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE.md)
  [![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)](#)
  [![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111)](#)
  [![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](#)
  [![Valkey](https://img.shields.io/badge/Valkey-8.1-C9284D)](#)
</div>

---

# Русский

## Что это

**Slime Core** — открытое ядро платформы Slime. Репозиторий содержит только kernel/core и общую модульную инфраструктуру. Прикладные продуктовые модули намеренно не включены.

В эту редакцию ядра входят не только базовые пользователи и роли, но и актуальные kernel-компоненты из основной ветки Slime:

- авторизация по JWT access/refresh token;
- пользователи и древовидная иерархия ролей;
- флаги доступа и permission cache;
- 2FA и backup codes;
- доверенные устройства и управление активными сессиями;
- защищённые credentials;
- rate limiting, whitelist и временные блокировки;
- системные alerts и уведомления;
- Valkey Streams + DLQ для core workers;
- ClickHouse для core metrics и операционных request/event таблиц;
- системный Telegram Bot;
- привязка Telegram-аккаунта сотрудника;
- QR/login primitives;
- **Employee WebApp**: конструктор layout, runtime, custom sections и role layouts;
- **Core Storage**: внешние S3-compatible профили, приватные объекты и presigned delivery;
- RU/EN интерфейс и сохранение языка пользователя;
- адаптивная React/Vite admin-панель.

### Что не входит

В репозитории **нет** прикладных модулей:

```text
analytics
audit
constructor
demo
helpdesk
payroll
transport_telegram
workforce
```

При этом общая инфраструктура модулей (`registry`, `module_loader`, `flag_registry`, `transport_hooks`) остаётся частью ядра, чтобы внешний модуль можно было подключать к Slime Core без переписывания kernel.

> Системный Telegram Bot в `core` — это kernel-функция. Отдельный `transport_telegram` как транспортный модуль в репозиторий не включён.

---

## Архитектура

```mermaid
flowchart LR
    U[Browser] --> N[nginx]
    N --> F[React / Vite]
    N --> B[FastAPI]

    B --> P[(PostgreSQL)]
    B --> V[(Valkey)]
    B --> C[(ClickHouse)]
    B --> S[(External S3-compatible storage)]

    V --> AW[alerts-worker]
    V --> MW[metrics-worker]
    V --> NW[notification-worker]
```

### PostgreSQL

Хранит состояние ядра:

- users / roles / flags;
- 2FA и trusted devices;
- credentials;
- Telegram account-link и QR sessions;
- Employee WebApp sections/layouts/sessions;
- storage profiles и metadata файлов.

### Valkey

Используется для:

- cache;
- permission cache;
- rate limiting;
- core Streams;
- notifications;
- DLQ и retry-механики.

### ClickHouse

Используется ядром для метрик и операционных таблиц. Прикладные analytics/audit-модули сюда не включены.

### Core Storage

Slime Core **не поднимает bundled MinIO**. Хранилище настраивается в интерфейсе как внешний S3-compatible provider:

- AWS S3;
- Cloudflare R2;
- MinIO, поднятый отдельно;
- Selectel / Yandex / другие S3-compatible providers.

Secrets storage-профилей шифруются на стороне ядра. Для приватных объектов можно использовать короткоживущие presigned URL.

---

## Быстрый запуск

### Требования

- Docker Engine / Docker Desktop;
- Docker Compose v2;
- Git, если репозиторий клонируется через Git.

### 1. Скачать

```bash
git clone https://github.com/akvatom/slime.git
cd slime
```

### 2. Настроить окружение

Для локального запуска можно использовать `.env.example` напрямую.

Для собственных значений:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

После этого запускайте Compose так:

```powershell
$env:SLIME_ENV_FILE = ".env"
```

или измените переменную `SLIME_ENV_FILE` удобным для вашей среды способом.

### 3. Запустить сервисы

```bash
docker compose up -d --build
```

### 4. Применить миграции

```bash
docker compose exec backend alembic upgrade head
```

Текущий core-only head:

```text
0003_core_webapp_storage_telegram
```

### 5. Seed

```bash
docker compose exec backend python -m app.seed
```

Локальный seed по умолчанию:

```text
login:    admin
password: admin123
```

Сразу смените пароль за пределами локальной разработки.

### 6. Открыть

| Назначение | URL |
|---|---|
| Web UI | `http://localhost` |
| Swagger | `http://localhost/docs` |
| OpenAPI | `http://localhost/openapi.json` |

---

## Docker Compose

Поднимаются только сервисы ядра:

| Сервис | Назначение |
|---|---|
| `nginx` | единая HTTP-точка входа |
| `frontend` | React production build |
| `backend` | FastAPI API |
| `db` | PostgreSQL 17 |
| `valkey` | cache / rate limit / streams |
| `clickhouse` | metrics / operational tables |
| `alerts-worker` | core alert rules |
| `metrics-worker` | обработка core metrics stream |
| `notification-worker` | системные уведомления |

В Compose нет workers прикладных модулей.

---

## Employee WebApp

Employee WebApp является частью kernel и поэтому находится в этой core-only редакции.

В ядре есть:

- конструктор role-dependent layout;
- custom sections;
- registry для cards/sections внешних модулей;
- runtime;
- WebApp sessions;
- Telegram/QR authentication primitives.

Внешние модули могут объявлять свои Employee WebApp sections/cards через manifest, не меняя сам core.

---

## Storage

Раздел **Storage** позволяет управлять S3-compatible профилями:

- endpoint/public endpoint;
- region;
- bucket;
- access key / encrypted secret key;
- path-style;
- default profile;
- upload limit;
- TTL presigned URL.

Core хранит metadata файла отдельно от storage provider, поэтому прикладные модули могут ссылаться на `CoreFile`, не привязываясь к конкретному S3-вендору.

---

## Языки

Core UI поддерживает:

```text
ru
en
```

Язык сохраняется для пользователя через account preferences. Внешние frontend-модули могут регистрировать собственные переводы через общий i18n registry.

---

## Структура

```text
slime/
├── backend/
│   ├── alembic/
│   │   └── versions/
│   │       ├── 0001_core_v1.py
│   │       ├── 0002_add_user_language.py
│   │       └── 0003_core_webapp_storage_telegram.py
│   └── app/
│       ├── api/v1/core/
│       ├── core/
│       ├── models/core/
│       ├── modules/
│       │   ├── core/
│       │   └── *.py              # generic module infrastructure
│       ├── schemas/core/
│       └── services/core/
├── frontend/
│   └── src/
│       ├── app/
│       ├── modules/
│       │   ├── core/
│       │   └── registry.js
│       ├── shared/
│       └── widgets/
├── nginx/
├── .env.example
├── docker-compose.yml
└── LICENSE.md
```

---

## Разработка

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Linux/macOS
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

Windows PowerShell activation:

```powershell
.\.venv\Scripts\Activate.ps1
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

---

## Добавление внешних модулей

Slime Core сохраняет module registry/manifest архитектуру. Внешний модуль может добавить:

- routes;
- flags;
- workers;
- models/services;
- admin WebApp pages/widgets/actions/providers;
- Employee WebApp sections/cards;
- transport hooks.

Core сам при этом можно оставлять без изменений.

---

## Production checklist

Перед внешним развёртыванием как минимум:

```text
DEBUG=false
ENVIRONMENT=production
SECRET_KEY=<long random secret>
POSTGRES_PASSWORD=<strong password>
CLICKHOUSE_PASSWORD=<strong password>
TRUSTED_DEVICE_COOKIE_SECURE=true
FRONTEND_URL=https://your-app.example.com
PUBLIC_BASE_URL=https://your-api.example.com
CORS_ORIGINS=https://your-app.example.com
```

Также настройте TLS/reverse proxy и внешний S3-compatible storage profile.

---

## Лицензия

Slime Core распространяется по [MIT License](LICENSE.md).

```text
Copyright (c) 2026 Omar Akhmetov
```

---

# English

## What is Slime Core?

**Slime Core** is the open kernel of the Slime platform. This repository contains the kernel and generic module infrastructure only. Product/application modules are intentionally excluded.

The current core includes:

- JWT access/refresh authentication;
- users and hierarchical roles;
- permission flags and permission cache;
- 2FA, backup codes and trusted devices;
- active session management;
- encrypted credentials;
- rate limiting, whitelist and temporary bans;
- core alerts and notifications;
- Valkey Streams and DLQ tooling;
- ClickHouse core metrics / operational tables;
- system Telegram Bot;
- employee Telegram account linking;
- QR/login primitives;
- **Employee WebApp** constructor, runtime, custom sections and role layouts;
- **Core Storage** with external S3-compatible profiles and private object delivery;
- persistent RU/EN user interface preferences;
- React/Vite administration UI.

### Not included

This core-only repository does **not** bundle these product modules:

```text
analytics
audit
constructor
demo
helpdesk
payroll
transport_telegram
workforce
```

Generic module infrastructure stays in the kernel so external modules can register routes, permissions, workers, WebApp entries and hooks without changing Slime Core.

> The system Telegram Bot belongs to the kernel. The separate `transport_telegram` product transport module is not included.

---

## Architecture

```mermaid
flowchart LR
    U[Browser] --> N[nginx]
    N --> F[React / Vite]
    N --> B[FastAPI]

    B --> P[(PostgreSQL)]
    B --> V[(Valkey)]
    B --> C[(ClickHouse)]
    B --> S[(External S3-compatible storage)]

    V --> AW[alerts-worker]
    V --> MW[metrics-worker]
    V --> NW[notification-worker]
```

PostgreSQL owns kernel state, Valkey provides cache/rate limiting/streams, ClickHouse stores core metrics and operational data, and file bytes live in a configured external S3-compatible provider.

Slime Core does **not** bundle MinIO. You can configure AWS S3, Cloudflare R2, a separately deployed MinIO instance or another S3-compatible provider from the Storage section.

---

## Quick start

### Requirements

- Docker Engine / Docker Desktop;
- Docker Compose v2;
- Git if you want to clone the repository.

### 1. Clone

```bash
git clone https://github.com/akvatom/slime.git
cd slime
```

### 2. Environment

The local stack can use `.env.example` directly. For custom values:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

### 3. Start

```bash
docker compose up -d --build
```

### 4. Migrate

```bash
docker compose exec backend alembic upgrade head
```

Current core-only Alembic head:

```text
0003_core_webapp_storage_telegram
```

### 5. Seed

```bash
docker compose exec backend python -m app.seed
```

Local defaults:

```text
username: admin
password: admin123
```

Change the default password immediately outside local development.

### 6. Open

| Purpose | URL |
|---|---|
| Web UI | `http://localhost` |
| Swagger | `http://localhost/docs` |
| OpenAPI | `http://localhost/openapi.json` |

---

## Core services

| Service | Purpose |
|---|---|
| `nginx` | single HTTP entry point |
| `frontend` | React production build |
| `backend` | FastAPI API |
| `db` | PostgreSQL 17 |
| `valkey` | cache, rate limiting and streams |
| `clickhouse` | metrics and operational tables |
| `alerts-worker` | core alert checks |
| `metrics-worker` | core metrics processing |
| `notification-worker` | system notifications |

No product-module workers are included.

---

## Employee WebApp

Employee WebApp is part of the kernel. Core provides:

- role-dependent layouts;
- custom sections;
- external module section/card registry;
- runtime;
- WebApp sessions;
- Telegram/QR authentication primitives.

External modules can publish their own Employee WebApp sections/cards through manifests without changing the kernel.

---

## Storage

Core Storage manages external S3-compatible profiles with:

- endpoint and optional public endpoint;
- region and bucket;
- access key and encrypted secret key;
- path-style addressing;
- default/active profile state;
- upload limits;
- presigned URL TTL.

File metadata is stored as `CoreFile`, independently from any specific S3 vendor.

---

## Languages

The core interface supports:

```text
ru
en
```

The selected language is stored in account preferences. External frontend modules can register their own translations through the shared i18n registry.

---

## Development

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

---

## External module model

The public core keeps the manifest/registry architecture. External modules can register:

- API routes;
- permissions;
- workers;
- models and services;
- Admin WebApp pages/widgets/actions/providers;
- Employee WebApp sections/cards;
- transport hooks.

That keeps the kernel stable while application functionality stays modular.

---

## Production checklist

At minimum, replace local defaults:

```text
DEBUG=false
ENVIRONMENT=production
SECRET_KEY=<long random secret>
POSTGRES_PASSWORD=<strong password>
CLICKHOUSE_PASSWORD=<strong password>
TRUSTED_DEVICE_COOKIE_SECURE=true
FRONTEND_URL=https://your-app.example.com
PUBLIC_BASE_URL=https://your-api.example.com
CORS_ORIGINS=https://your-app.example.com
```

Configure TLS/reverse proxy and an external S3-compatible storage profile as well.

---

## License

Slime Core is distributed under the [MIT License](LICENSE.md).

```text
Copyright (c) 2026 Omar Akhmetov
```
