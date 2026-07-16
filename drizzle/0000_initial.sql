create table if not exists approval_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null,
  source_type text not null,
  source_id text not null,
  title text not null,
  description text,
  reviewer_user_ids text[] not null,
  status text not null default 'pending',
  decision_comment text,
  decision_reason text,
  decided_by_user_id text,
  decided_at timestamptz,
  created_by_user_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approval_requests_status_check check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  constraint approval_requests_source_type_check check (source_type in ('publication', 'scenario', 'edit', 'external'))
);

create index if not exists approval_requests_workspace_status_idx
  on approval_requests (workspace_id, status);

create index if not exists approval_requests_workspace_created_idx
  on approval_requests (workspace_id, created_at);

create table if not exists idempotency_keys (
  workspace_id text not null,
  user_id text not null,
  key text not null,
  request_hash text not null,
  response_status integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id, key)
);

create table if not exists approval_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null,
  approval_request_id uuid not null references approval_requests(id) on delete cascade,
  actor_user_id text not null,
  action text not null,
  from_status text,
  to_status text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint approval_audit_logs_action_check check (action in ('created', 'approved', 'rejected', 'cancelled'))
);

create index if not exists approval_audit_logs_request_idx
  on approval_audit_logs (approval_request_id);

create index if not exists approval_audit_logs_workspace_idx
  on approval_audit_logs (workspace_id);

create table if not exists outbox_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null,
  event_type text not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  payload jsonb not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists outbox_events_status_idx
  on outbox_events (status, created_at);

create index if not exists outbox_events_aggregate_idx
  on outbox_events (aggregate_type, aggregate_id);
