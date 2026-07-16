import { sql } from 'drizzle-orm'

import type { TDb } from './index'

export const resetDatabase = async (db: TDb) => {
  await db.execute(sql`
    truncate table
      approval_audit_logs,
      outbox_events,
      idempotency_keys,
      approval_requests
    restart identity cascade
  `)
}
