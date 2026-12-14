import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameStartEffect } from '../src/features/game/components/GameStartEffect'

afterEach(() => vi.useRealTimers())
describe('Match countdown', () => {
  it('counts 3, 2, 1 before starting and removes the overlay', () => {
    vi.useFakeTimers()
    render(<GameStartEffect matchId="match-1" startsAt={Date.now() + 3000} />)
    expect(screen.getByRole('status')).toHaveTextContent('3')
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByRole('status')).toHaveTextContent('2')
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByRole('status')).toHaveTextContent('1')
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByRole('status')).toHaveTextContent('CHIẾN THÔI!')
    act(() => vi.advanceTimersByTime(700))
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('does not replay an expired countdown when rejoining an ongoing match', () => {
    render(<GameStartEffect matchId="match-1" startsAt={Date.now() - 1000} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
