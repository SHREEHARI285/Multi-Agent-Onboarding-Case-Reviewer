import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { decodeJson } from '../database/connection.ts'
import { now } from '../errors.ts'
import type { AuditEvent } from '../schemas/contracts.ts'

export function auditRepository(db: DatabaseSync) {
  const insert = db.prepare('INSERT INTO audit_events (review_run_id, event_type, event_details, created_at) VALUES (?, ?, ?, ?)')
  const select = db.prepare(`SELECT id, review_run_id reviewRunId, event_type eventType, event_details eventDetails,
    created_at createdAt FROM audit_events WHERE review_run_id = ? ORDER BY id`)
  return {
    append(runId: string, eventType: string, details: AuditEvent['eventDetails']) {
      insert.run(runId, eventType, JSON.stringify(details), now())
    },
    list(runId: string): AuditEvent[] {
      return (select.all(runId) as (Omit<AuditEvent, 'eventDetails'> & { eventDetails: string })[])
        .map(event => ({ ...event, eventDetails: z.record(z.string(), z.unknown()).parse(decodeJson(event.eventDetails)) }))
    }
  }
}
