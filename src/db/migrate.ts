import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'

import { db, pool } from './index'

const migrationsPath = join(process.cwd(), 'drizzle')
const migrationFiles = (await readdir(migrationsPath))
  .filter(fileName => fileName.endsWith('.sql'))
  .sort()

for (const fileName of migrationFiles) {
  const migration = await Bun.file(join(migrationsPath, fileName)).text()

  await db.execute(sql.raw(migration))
  console.info(`Applied migration ${fileName}`)
}

await pool.end()

console.info('Database migrations applied')
