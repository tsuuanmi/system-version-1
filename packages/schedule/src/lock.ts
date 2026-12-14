/** The Pass lock: one Pass at a time per repository, held by the kernel (an abstract Unix socket). */
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:net'
import { join } from 'node:path'
import { canonicalRepo } from './repository.ts'

/**
 * The abstract Unix socket name for a pass lock scoped to `$DSH_HOME/system` and one canonical
 * repository; the kernel releases it the instant the process ends (even on SIGKILL).
 */
function passLockName(home: string, canonicalRepository: string): string {
  const systemDir = canonicalRepo(join(home, 'system'))
  return `\0system-carry:${createHash('sha256').update(`${systemDir}\0${canonicalRepository}`).digest('hex')}`
}

/**
 * Takes the lock of each canonical repository, one by one. A repository whose lock another Pass holds is reported in `busy`
 * (the Pass leaves it out); the locks taken stay held in `held` until `release`.
 */
export async function acquirePassLock(home: string, repositories: string[]): Promise<{ held: string[]; busy: string[]; release(): Promise<void> }> {
  if (process.platform !== 'linux') throw new Error(`the pass lock needs Linux abstract Unix sockets; this is ${process.platform}`)
  const sorted = [...new Set(repositories.map(canonicalRepo))].sort()
  const servers: Server[] = []
  const held: string[] = []
  const busy: string[] = []
  const release = async () => {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((done) => {
            server.close(() => done())
          }),
      ),
    )
  }
  for (const repo of sorted) {
    const server = createServer((socket) => socket.destroy())
    try {
      await new Promise<void>((bound, refuse) => {
        server.once('error', refuse)
        server.listen({ path: passLockName(home, repo) }, bound)
      })
      servers.push(server)
      held.push(repo)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        busy.push(repo)
        continue
      }
      await release()
      throw error
    }
  }
  return { held, busy, release }
}
