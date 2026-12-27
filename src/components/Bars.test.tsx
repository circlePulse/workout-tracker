// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SyncStatus } from '../state/sync'
import { SyncButton, SyncTrouble, useSteadyStatus } from './Bars'

function Phone({ status, notKept = false }: { status: SyncStatus; notKept?: boolean }) {
  return <SyncTrouble status={useSteadyStatus(status)} notKept={notKept} onSync={() => {}} wide={false} />
}
const warning = () => screen.queryByRole('status')?.querySelector('span')?.textContent

afterEach(cleanup)

describe('sync in the bars', () => {
  it('keeps the warning up while it tries again, and drops it once synced', () => {
    const { rerender } = render(<Phone status="saving" />)
    expect(warning()).toBeUndefined()
    for (const status of ['offline', 'saving', 'offline', 'loading'] as const) {
      rerender(<Phone status={status} />)
      expect(warning()).toBe('Offline. Saved on this device')
    }
    rerender(<Phone status="synced" />)
    expect(warning()).toBeUndefined()
    rerender(<Phone status="saving" />)
    expect(warning()).toBeUndefined()
  })

  it('never says changes are saved when this device is full', () => {
    const { rerender } = render(<Phone status="offline" notKept />)
    expect(warning()).toContain('Not saved')
    rerender(<SyncTrouble status="saving" notKept onSync={() => {}} wide />)
    expect(warning()).toContain('Not saved')
    rerender(<SyncButton status="offline" notKept onSync={() => {}} />)
    expect(screen.getByRole('button').textContent).toBe('Not saved')
  })

  it('syncs when pressed', () => {
    const onSync = vi.fn()
    render(<SyncButton status="synced" notKept={false} onSync={onSync} />)
    fireEvent.click(screen.getByRole('button', { name: 'Synced. Sync now' }))
    expect(onSync).toHaveBeenCalledOnce()
  })
})
