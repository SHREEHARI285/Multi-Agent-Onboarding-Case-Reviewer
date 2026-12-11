import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { createCase } from '../schemas/contracts.ts'
import { caseRepository } from '../repositories/case.repository.ts'
import { decodeJson, openDatabase } from './connection.ts'

export function seedDatabase(db: DatabaseSync) {
  const fixtures = z.array(createCase).parse(decodeJson(readFileSync(new URL('./synthetic-cases.json', import.meta.url), 'utf8')))
  const cases = caseRepository(db)
  for (const fixture of fixtures) cases.insert(fixture, fixture.caseReference, true)
  return fixtures.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = openDatabase()
  try {
    console.log(`Synthetic seed complete (${seedDatabase(db)} fixture references).`)
  } finally {
    db.close()
  }
}
