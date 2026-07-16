# approval-service

Backend-сервис согласования контента перед публикацией.

Стек: `Bun`, `TypeScript`, `Hono`, `PostgreSQL`, `Drizzle ORM`, `Zod`.

## Возможности

- создание заявки на согласование;
- список заявок внутри workspace;
- получение одной заявки;
- approve / reject / cancel;
- изоляция данных по `workspace_id`;
- идемпотентное создание через `Idempotency-Key`;
- audit trail для успешных изменений;
- transactional outbox для будущих интеграций.

## Env

Скопируйте `.env.example`:

```bash
cp .env.example .env
```

Переменные:

```bash
DATABASE_URL=postgres://approval:approval@localhost:5432/approval_service
PORT=3000
NODE_ENV=development
```

## Запуск через Docker Compose

```bash
docker compose up --build
```

Сервис будет доступен на `http://localhost:3000`.

## Локальный запуск

```bash
bun install
bun run migrate
bun run dev
```

## Тесты

Unit tests:

```bash
bun test test/unit.test.ts
```

Все тесты:

```bash
bun test
```

Integration tests требуют PostgreSQL и переменную `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgres://approval:approval@localhost:5432/approval_service bun test test/integration.test.ts
```

Проверка типов:

```bash
bun run typecheck
```

## Auth-заглушка

Все `/api/v1/...` endpoints требуют header `X-Auth-Context`:

```json
{
  "workspaceId": "wks_1",
  "userId": "usr_1",
  "actions": ["approval:read", "approval:create", "approval:decide", "approval:cancel"]
}
```

`workspaceId` в header должен совпадать с `workspace_id` в path.

Actions:

- `approval:read` — чтение заявок;
- `approval:create` — создание заявки;
- `approval:decide` — approve / reject;
- `approval:cancel` — cancel.

## API examples

```bash
AUTH='{"workspaceId":"wks_1","userId":"usr_1","actions":["approval:read","approval:create","approval:decide","approval:cancel"]}'
```

Health:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/ready
```

Create:

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests \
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

List:

```bash
curl "http://localhost:3000/api/v1/workspaces/wks_1/approval-requests?limit=50&offset=0" \
  -H "X-Auth-Context: $AUTH"
```

Get one:

```bash
curl http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/{request_id} \
  -H "X-Auth-Context: $AUTH"
```

Approve:

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/{request_id}/approve \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"comment":"Approved"}'
```

Reject:

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/{request_id}/reject \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"reason":"Brand tone is wrong"}'
```

Cancel:

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/wks_1/approval-requests/{request_id}/cancel \
  -H "Content-Type: application/json" \
  -H "X-Auth-Context: $AUTH" \
  -d '{"reason":"Draft was removed"}'
```

## Миграции

Runtime migration runner исполняет SQL-файлы из `drizzle/` по имени:

```bash
bun run migrate
```

Для генерации будущих миграций из Drizzle schema:

```bash
bun run db:generate
```
