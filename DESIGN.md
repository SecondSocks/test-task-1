# DESIGN

## Границы сервиса

`approval-service` отвечает только за процесс согласования. Публикации, сценарии, материалы, пользователи и workspace существуют во внешних системах и передаются как строковые идентификаторы.

Сервис не хранит credentials, media files, provider payloads и не вызывает внешние API.

## Модель данных

Основная таблица — `approval_requests`.

Заявка хранит:

- `workspace_id`;
- внешний источник: `source_type`, `source_id`;
- человекочитаемые поля: `title`, `description`;
- список reviewer ids;
- статус;
- итоговое решение;
- автора создания и автора решения.

Дополнительные таблицы:

- `idempotency_keys` — защита от дублей при повторе create-запроса;
- `approval_audit_logs` — история успешных изменений;
- `outbox_events` — transactional outbox для будущей интеграции с брокером.

## Workspace isolation

Все операции с заявками фильтруются по `workspace_id`.

Auth-заглушка передает `workspaceId` в `X-Auth-Context`. Он обязан совпадать с `workspace_id` из URL. Если не совпадает, сервис возвращает `403`.

Получение заявки из другого workspace возвращает `404`, а не чужие данные.

## Idempotency

Создание заявки требует `Idempotency-Key`.

Ключ scoped по:

- `workspace_id`;
- `user_id`;
- `key`.

Сервис считает стабильный SHA-256 hash тела запроса. Повтор с тем же key и тем же body возвращает сохраненный ответ. Повтор с тем же key, но другим body возвращает `409`.

## Status transitions

Статусы:

- `pending`;
- `approved`;
- `rejected`;
- `cancelled`.

Финальные статусы: `approved`, `rejected`, `cancelled`.

Любое финальное решение допустимо только из `pending`. После финального статуса заявка не может перейти в другое финальное состояние.

Решение выполняется в транзакции:

- строка заявки блокируется через `select ... for update`;
- обновление дополнительно ограничено `where status = 'pending'`;
- audit log и outbox event пишутся в той же транзакции.

Это защищает от параллельных approve/reject/cancel.

## Events / integrations

Сервис не публикует события во внешний брокер в рамках тестового задания.

Вместо этого используется `outbox_events`:

- `approval_request.created`;
- `approval_request.approved`;
- `approval_request.rejected`;
- `approval_request.cancelled`.

Будущий publisher сможет читать `pending` события и отправлять их во внешний брокер.

## Sanitization policy

Публичные ответы, audit metadata и outbox payload проходят через sanitizer.

Удаляются ключи:

- `token`;
- `secret`;
- `email`;
- `storageKey`;
- `signedUrl`;
- `providerUrl`;
- `providerPayload`.

Дополнительно сервис не логирует request body целиком.

## Компромиссы

- Auth реализован как заглушка через `X-Auth-Context`, потому что реальные auth-сервисы вне scope задания.
- Внешние entity ids не валидируются через соседние сервисы.
- Outbox publisher не реализован, только надежная запись событий.
- SQL migration runner намеренно простой: он исполняет SQL-файлы из `drizzle/`. Drizzle schema остается источником типов и основой для будущей генерации миграций.
