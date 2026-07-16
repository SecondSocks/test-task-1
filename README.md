# approval-service

Backend-сервис согласования контента перед публикацией.

Сервис принимает заявки на согласование, хранит их внутри workspace, фиксирует итоговое решение и оставляет audit trail для каждого успешного изменения.

## Стек

- Runtime: `Bun`
- Language: `TypeScript`
- HTTP: `Hono`
- Database: `PostgreSQL`
- ORM / schema: `Drizzle ORM`
- Validation: `Zod`
- Tests: `bun test`

## Возможности

- создание заявки на согласование;
- получение списка заявок внутри workspace;
- получение одной заявки;
- approve / reject / cancel;
- изоляция данных по `workspace_id`;
- идемпотентное создание через `Idempotency-Key`;
- запрет смены финального статуса;
- audit log для успешных изменений;
- transactional outbox для будущей интеграции через события;
- санитизация публичных ответов, audit metadata и outbox payload.

## Быстрый запуск через Docker

```bash
docker compose up --build
```

После запуска сервис доступен на:

```bash
http://localhost:3000
```

Проверка:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:3000/ready
```

Ожидаемо:

- `/health` возвращает `200` и `{"status":"ok"}`;
- `/ready` возвращает `200`, если PostgreSQL доступен.

## Локальный запуск без Docker

Нужен локальный PostgreSQL.

```bash
cp .env.example .env
bun install
bun run migrate
bun run dev
```

Переменные окружения:

```bash
DATABASE_URL=postgres://approval:approval@localhost:5432/approval_service
PORT=3000
NODE_ENV=development
```

## Auth-заглушка

Все `/api/v1/...` endpoints требуют header `X-Auth-Context`.

Формат:

```json
{
  "workspaceId": "wks_1",
  "userId": "usr_1",
  "actions": ["approval:read", "approval:create", "approval:decide", "approval:cancel"]
}
```

`workspaceId` из header обязан совпадать с `workspace_id` в URL. Иначе сервис вернет `403`.

Actions:

| Action | Для чего нужен |
| --- | --- |
| `approval:read` | чтение заявок |
| `approval:create` | создание заявки |
| `approval:decide` | approve / reject |
| `approval:cancel` | cancel |

Для curl-примеров:

```bash
AUTH='{"workspaceId":"wks_1","userId":"usr_1","actions":["approval:read","approval:create","approval:decide","approval:cancel"]}'
```

## API

### Create approval request

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -H "Idempotency-Key: create-approval-1" \
  -d '{
    "sourceType": "publication",
    "sourceId": "pub_123",
    "title": "Instagram reel draft",
    "description": "Needs final approval",
    "reviewerUserIds": ["usr_1", "usr_2"]
  }'
```

Ожидаемо: `201 Created`.

Сохрани `data.id` из ответа. Он нужен для get / approve / reject / cancel:

```bash
REQUEST_ID="<id from create response>"
```

Важно: `{request_id}` в примерах ниже нужно заменить на настоящий UUID. Если отправить строку `{request_id}` буквально, сервис вернет `400`.

### List approval requests

```bash
curl -i "http://localhost:3000/api/v1/workspaces/wks_1/approval-requests?limit=50&offset=0" \
  -H "X-Auth-Context: $AUTH"
```

Фильтр по статусу:

```bash
curl -i "http://localhost:3000/api/v1/workspaces/wks_1/approval-requests?status=pending" \
  -H "X-Auth-Context: $AUTH"
```

### Get one approval request

```bash
curl -i http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/$REQUEST_ID \
  -H "X-Auth-Context: $AUTH"
```

### Approve

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/$REQUEST_ID/approve \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"comment":"Approved"}'
```

Ожидаемо: `200 OK`, статус заявки станет `approved`.

### Reject

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/$REQUEST_ID/reject \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"reason":"Brand tone is wrong"}'
```

Ожидаемо: `200 OK`, статус заявки станет `rejected`.

### Cancel

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/$REQUEST_ID/cancel \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"reason":"Draft was removed"}'
```

Ожидаемо: `200 OK`, статус заявки станет `cancelled`.

## Проверка требований из ТЗ вручную

### Idempotency

Повтори create-запрос с тем же `Idempotency-Key` и тем же body.

Ожидаемо:

- статус ответа снова `201`;
- новая заявка не создается;
- возвращается сохраненный ответ.

Повтори create-запрос с тем же `Idempotency-Key`, но другим body:

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -H "Idempotency-Key: create-approval-1" \
  -d '{
    "sourceType": "publication",
    "sourceId": "pub_123",
    "title": "Changed title",
    "reviewerUserIds": ["usr_1"]
  }'
```

Ожидаемо: `409 Conflict`.

### Workspace isolation

```bash
AUTH_OTHER='{"workspaceId":"wks_2","userId":"usr_1","actions":["approval:read"]}'
```

Попытка прочитать заявку из другого workspace:

```bash
curl -i http://localhost:3000/api/v1/workspaces/wks_2/approval-requests/$REQUEST_ID \
  -H "X-Auth-Context: $AUTH_OTHER"
```

Ожидаемо: `404 Not Found`.

Workspace mismatch:

```bash
curl -i http://localhost:3000/api/v1/workspaces/wks_1/approval-requests \
  -H "X-Auth-Context: $AUTH_OTHER"
```

Ожидаемо: `403 Forbidden`.

### Final status protection

После успешного approve попробуй reject той же заявки:

```bash
curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/$REQUEST_ID/reject \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"reason":"Too late"}'
```

Ожидаемо: `409 Conflict`.

### Permissions

```bash
AUTH_READ_ONLY='{"workspaceId":"wks_1","userId":"usr_1","actions":["approval:read"]}'

curl -i -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH_READ_ONLY" \
  -H "Idempotency-Key: no-permission-1" \
  -d '{
    "sourceType": "publication",
    "sourceId": "pub_999",
    "title": "No permission",
    "reviewerUserIds": ["usr_1"]
  }'
```

Ожидаемо: `403 Forbidden`.

## Автоматические тесты

Unit tests:

```bash
bun test test/unit.test.ts
```

Все тесты:

```bash
bun test
```

Integration tests требуют PostgreSQL и `TEST_DATABASE_URL`.

Если PostgreSQL из Docker Compose проброшен на `localhost:5432`:

```bash
TEST_DATABASE_URL=postgres://approval:approval@localhost:5432/approval_service bun test test/integration.test.ts
```

Внимание: integration tests очищают таблицы через `truncate`. Не запускайте их на базе с нужными ручными данными.

Проверка типов:

```bash
bun run typecheck
```

## Миграции

Применить миграции:

```bash
bun run migrate
```

Runtime migration runner исполняет SQL-файлы из `drizzle/` по имени.

Для генерации будущих миграций из Drizzle schema:

```bash
bun run db:generate
```

## Структура проекта

```text
src/
  app.ts                     Hono app
  index.ts                   HTTP server entrypoint
  config/env.ts              env validation
  db/schema.ts               Drizzle schema
  db/migrate.ts              SQL migration runner
  modules/auth/              mock auth
  modules/approval/          approval routes, service, repository, schemas
  shared/                    errors, validation, responses, sanitizer
test/
  unit.test.ts
  integration.test.ts
drizzle/
  0000_initial.sql
```

## Дизайн

Короткое описание модели данных, границ сервиса, idempotency, audit trail, outbox events и компромиссов находится в `DESIGN.md`.
