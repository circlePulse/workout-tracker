import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultState } from '../engine/engine'
import type { ProgramState } from '../engine/types'
import { AuthError, OfflineError, REQUEST_TIMEOUT_MS, fetchState, type PushResult } from './api'
import { PUSH_DEBOUNCE_MS, RETRY_MS, createSyncStore, type SyncApi } from './syncStore'

/** Told apart by the pull-up goal, a number nothing here reads. */
const program = (goal: number): ProgramState => {
  const s = defaultState('A')
  return { ...s, fpp: { ...s.fpp, goal } }
}
const goalOf = (s: ProgramState | null | undefined) => s?.fpp.goal ?? null

/** The real API's rules, with a network that can be cut, slowed, or lose an answer. */
function fakeServer(start: ProgramState | null) {
  const row = { state: start && JSON.stringify(start), version: start ? 1 : 0 }
  const net = {
    up: true,
    loseAnswers: false,
    expired: false,
    pushes: 0,
    /** Holds the next request of this kind until it is let go. */
    hold: null as 'fetch' | 'push' | null,
    release: () => {},
  }
  const travel = async <T>(kind: 'fetch' | 'push', handle: () => T): Promise<T> => {
    if (!net.up) throw new OfflineError('down')
    if (net.expired) throw new AuthError('expired')
    const answer = handle()
    if (net.hold === kind) {
      net.hold = null
      await new Promise<void>((r) => (net.release = r))
    }
    if (net.loseAnswers) throw new OfflineError('answer lost')
    return answer
  }
  const read = () => ({ state: row.state ? (JSON.parse(row.state) as ProgramState) : null, version: row.version })
  const write = (state: ProgramState, version: number): PushResult => {
    if (row.state ? version !== row.version : version !== 0) return { ok: false, conflict: read() }
    row.version = row.state ? row.version + 1 : Date.now()
    row.state = JSON.stringify(state)
    return { ok: true, version: row.version }
  }
  const api: SyncApi = {
    getToken: () => 'token',
    setToken: () => {},
    login: async () => {
      net.expired = false
    },
    fetchState: () => travel('fetch', read),
    pushState: (state, version) => {
      net.pushes++
      return travel('push', () => write(state, version))
    },
    resetState: () =>
      travel('push', () => {
        row.state = null
        row.version = 0
      }),
  }
  return {
    api,
    net,
    goal: () => goalOf(read().state),
    version: () => row.version,
    /** A save from somewhere else. */
    otherDevice: (goal: number) => write(program(goal), row.version),
  }
}

/** Opens the app. `close` is the app being killed: memory goes, storage stays. */
async function openApp(server: ReturnType<typeof fakeServer>) {
  const store = createSyncStore(server.api)
  void store.open()
  await vi.advanceTimersByTimeAsync(0)
  return store
}
const goal = (store: ReturnType<typeof createSyncStore>) => goalOf(store.getSnapshot().state)
const settle = () => vi.advanceTimersByTimeAsync(RETRY_MS + PUSH_DEBOUNCE_MS * 2)

beforeEach(() => {
  vi.useFakeTimers()
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('changes made without signal', () => {
  it('survive the app being closed and reopened with signal', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    server.net.up = false
    before.setState(program(2))
    await settle()
    expect(before.getSnapshot().status).toBe('offline')
    before.close()

    server.net.up = true
    const after = await openApp(server)
    expect(goal(after)).toBe(2)
    expect(server.goal()).toBe(2)
    expect(after.getSnapshot().status).toBe('synced')
  })

  it('survive being reopened several times before the signal returns', async () => {
    const server = fakeServer(program(1))
    let app = await openApp(server)
    server.net.up = false
    for (const n of [2, 3, 4]) {
      app.setState(program(n))
      app.close()
      app = await openApp(server)
      expect(goal(app)).toBe(n)
    }
    server.net.up = true
    await settle()
    expect(server.goal()).toBe(4)
  })

  it('survive a reload before the save goes out, with good signal', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    before.setState(program(2))
    expect(before.getSnapshot().status).toBe('saving')
    before.close()
    expect(goal(await openApp(server))).toBe(2)
    expect(server.goal()).toBe(2)
  })

  it('ask which copy to keep when another device has saved since', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    server.net.up = false
    before.setState(program(2))
    before.close()
    server.otherDevice(9)
    server.net.up = true

    const after = await openApp(server)
    expect(after.getSnapshot().status).toBe('conflict')
    expect(goal(after)).toBe(2)
    expect(server.goal()).toBe(9)

    // Closed without answering: nothing is decided, so it asks again.
    after.close()
    const again = await openApp(server)
    expect(goalOf(again.getSnapshot().conflict?.serverState)).toBe(9)
    again.resolveConflict('mine')
    await settle()
    expect(server.goal()).toBe(2)
  })

  it('survive the login expiring and a reload before logging back in', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    server.net.expired = true
    before.setState(program(2))
    await settle()
    expect(before.getSnapshot().authed).toBe(false)
    before.close()
    const after = await openApp(server)
    await after.login('x')
    await settle()
    expect(goal(after)).toBe(2)
    expect(server.goal()).toBe(2)
  })

  it('survive a reset that never reached the server', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    server.net.up = false
    app.setState(program(2))
    expect(await app.resetAll()).toBe(false)
    server.net.up = true
    await settle()
    expect(server.goal()).toBe(2)
  })
})

describe('a change made while the app is still loading', () => {
  const reopenSlowly = async (server: ReturnType<typeof fakeServer>) => {
    ;(await openApp(server)).close()
    server.net.hold = 'fetch'
    return openApp(server)
  }

  it('is kept, on screen and on the server', async () => {
    const server = fakeServer(program(1))
    const app = await reopenSlowly(server)
    app.setState(program(2))
    server.net.release()
    await settle()
    expect(goal(app)).toBe(2)
    expect(server.goal()).toBe(2)
  })

  it('is kept when it is saved before the slow answer arrives', async () => {
    const server = fakeServer(program(1))
    const app = await reopenSlowly(server)
    app.setState(program(2))
    await settle()
    expect(server.goal()).toBe(2)
    server.net.release()
    await settle()
    expect(goal(app)).toBe(2)
  })

  it('never overwrites newer work from another device', async () => {
    const server = fakeServer(program(1))
    ;(await openApp(server)).close()
    server.otherDevice(9)
    server.net.hold = 'fetch'
    const app = await openApp(server)
    app.setState(program(2))
    server.net.release()
    await settle()
    expect(server.goal()).toBe(9)
    expect(app.getSnapshot().status).toBe('conflict')
  })
})

describe('a save whose answer is lost', () => {
  it('is not mistaken for another device', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    server.net.loseAnswers = true
    app.setState(program(2))
    await vi.advanceTimersByTimeAsync(PUSH_DEBOUNCE_MS)
    expect(server.goal()).toBe(2)
    app.setState(program(3))
    server.net.loseAnswers = false
    await settle()
    expect(app.getSnapshot().status).toBe('synced')
    expect(server.goal()).toBe(3)
  })

  it('is still recognised after the app is closed and reopened', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    server.net.loseAnswers = true
    before.setState(program(2))
    await vi.advanceTimersByTimeAsync(PUSH_DEBOUNCE_MS)
    before.setState(program(3))
    before.close()
    server.net.loseAnswers = false
    const after = await openApp(server)
    await settle()
    expect(after.getSnapshot().conflict).toBeNull()
    expect(server.goal()).toBe(3)
  })
})

describe('a program erased from another device', () => {
  const erasedElsewhere = async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    await server.api.resetState()
    return { server, app }
  }

  it('is not brought back by a change here without asking', async () => {
    const { server, app } = await erasedElsewhere()
    app.setState(program(2))
    await settle()
    expect(server.goal()).toBeNull()
    expect(app.getSnapshot().conflict).toEqual({ serverState: null, serverVersion: 0 })
    app.resolveConflict('mine')
    await settle()
    expect(server.goal()).toBe(2)
  })

  it('is not brought back by reopening, and can be erased here too', async () => {
    const { server, app } = await erasedElsewhere()
    app.close()
    const again = await openApp(server)
    expect(again.getSnapshot().status).toBe('conflict')
    again.resolveConflict('server')
    await settle()
    expect(server.goal()).toBeNull()
    expect(again.getSnapshot()).toMatchObject({ state: null, status: 'synced' })
  })

  it('is not mistaken for the one set up after it', async () => {
    const { server, app } = await erasedElsewhere()
    server.otherDevice(9)
    app.setState(program(2))
    await settle()
    expect(server.goal()).toBe(9)
    expect(app.getSnapshot().status).toBe('conflict')
  })
})

describe('when this device has no room', () => {
  const fill = () => {
    const real = localStorage.setItem
    localStorage.setItem = (k, v) => {
      if (v.length > 20) throw new Error('full')
      real(k, v)
    }
    return () => (localStorage.setItem = real)
  }

  it('says unsent changes are not kept, until they are sent', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    fill()
    server.net.up = false
    app.setState(program(2))
    await settle()
    expect(app.getSnapshot().notKept).toBe(true)
    server.net.up = true
    await settle()
    expect(server.goal()).toBe(2)
    expect(app.getSnapshot().notKept).toBe(false)
  })

  it('does not send the older copy it still has as if it were new', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    const makeRoom = fill()
    app.setState(program(2))
    await settle()
    app.close()
    makeRoom()
    const again = await openApp(server)
    expect(again.getSnapshot().conflict).toBeNull()
    expect(goal(again)).toBe(2)
  })
})

describe('leaving and coming back', () => {
  it('sends straight away when the app is put away', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    app.setState(program(2))
    app.hidden()
    await vi.advanceTimersByTimeAsync(0)
    expect(server.goal()).toBe(2)
  })

  it('picks up what another device did when it is shown again', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    server.otherDevice(9)
    app.shown()
    await vi.advanceTimersByTimeAsync(0)
    expect(goal(app)).toBe(9)
  })
})

describe('saving', () => {
  it('keeps sets ticked while a save is on its way, if the app closes as it lands', async () => {
    const server = fakeServer(program(1))
    const before = await openApp(server)
    server.net.hold = 'push'
    before.setState(program(2))
    await vi.advanceTimersByTimeAsync(PUSH_DEBOUNCE_MS)
    before.setState(program(3))
    server.net.release()
    await vi.advanceTimersByTimeAsync(0)
    before.close()
    const after = await openApp(server)
    expect(goal(after)).toBe(3)
    expect(server.goal()).toBe(3)
  })

  it('stops while the question about another device is open', async () => {
    const server = fakeServer(program(1))
    const app = await openApp(server)
    server.otherDevice(9)
    app.setState(program(2))
    await settle()
    const asked = server.net.pushes
    await vi.advanceTimersByTimeAsync(60_000)
    expect(server.net.pushes).toBe(asked)
    app.resolveConflict('server')
    await settle()
    expect(goal(app)).toBe(9)
    expect(server.goal()).toBe(9)
  })

  it('gives up on a request that never answers', async () => {
    vi.stubGlobal('fetch', (_: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
    )
    const answer = expect(fetchState()).rejects.toBeInstanceOf(OfflineError)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await answer
  })
})

describe('opening', () => {
  it('takes newer work from the server when nothing here is unsent', async () => {
    const server = fakeServer(program(1))
    ;(await openApp(server)).close()
    server.otherDevice(9)
    expect(goal(await openApp(server))).toBe(9)
  })

  it('does not look like a new program when the server cannot be reached', async () => {
    const server = fakeServer(program(1))
    server.net.up = false
    const app = await openApp(server)
    expect(app.getSnapshot()).toMatchObject({ state: null, status: 'error' })
    server.net.up = true
    app.online()
    await settle()
    expect(goal(app)).toBe(1)
  })

  // What the build before this one left behind: no record of what was unsent.
  const leftByOldBuild = (goal: number, version: number) => {
    localStorage.setItem('workout-tracker-state-v1', JSON.stringify(program(goal)))
    localStorage.setItem('workout-tracker-version-v1', String(version))
  }

  it('sends a workout an older build left unsent', async () => {
    const server = fakeServer(program(1))
    leftByOldBuild(2, 1)
    expect(goal(await openApp(server))).toBe(2)
    expect(server.goal()).toBe(2)
  })

  it('takes the server copy over an older build that was only behind', async () => {
    const server = fakeServer(program(1))
    server.otherDevice(9)
    leftByOldBuild(1, 1)
    expect(goal(await openApp(server))).toBe(9)
    expect(server.version()).toBe(2)
  })
})
