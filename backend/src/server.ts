import { createApp } from './app.ts'
import { openDatabase } from './database/connection.ts'
import { reviewRepository } from './repositories/review.repository.ts'

const port = Number(process.env.PORT ?? 5000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.')

const db = openDatabase()
const server = createApp(db).listen(port, '127.0.0.1', (error?: Error) => {
  if (error) {
    db.close()
    console.error(`BankGuard could not listen on 127.0.0.1:${port}.`, error.message)
    process.exitCode = 1
    return
  }
  try {
    // Only a process that acquired the listening socket may recover unfinished runs.
    reviewRepository(db).recoverInterrupted()
  } catch (failure) {
    console.error('BankGuard could not recover interrupted reviews.', failure)
    process.exitCode = 1
    server.close(() => db.close())
    return
  }
  console.log(`BankGuard synthetic backend listening at http://127.0.0.1:${port}`)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => db.close()))
}
