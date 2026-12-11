import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

export const databasePath = () => process.env.BANKGUARD_DB ??
  fileURLToPath(new URL('../../data/bankguard.sqlite', import.meta.url))

export function openDatabase(path = databasePath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true })
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 250;')
    db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const decodeJson = (value: string): unknown => JSON.parse(value)
