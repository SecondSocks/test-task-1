import { createApp } from './app'
import { env } from './config/env'
import { db, pool } from './db'

const app = createApp(db)

Bun.serve({
  port: env.PORT,
  fetch: app.fetch
})

console.info(`approval-service is running on http://localhost:${env.PORT}`)

process.on('SIGTERM', () => {
  void pool.end()
})
