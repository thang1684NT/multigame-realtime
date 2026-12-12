import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ChessRankGuide, ChessRankProgress } from '../src/features/chess-ranks/ChessRankPanel'

describe('Chess rank information', () => {
  it('shows all eight badges and Elo thresholds in an accessible table', () => {
    render(<ChessRankGuide />)
    fireEvent.click(screen.getByText('Huy hiệu & bảng mốc Elo'))
    const table = screen.getByRole('table', { name: '8 bậc xếp hạng cờ vua' })
    expect(within(table).getAllByRole('row')).toHaveLength(9)
    expect(within(table).getByText('Đại kiện tướng')).toBeInTheDocument()
    expect(within(table).getByText('1800–2199')).toBeInTheDocument()
    expect(within(table).getByText('2200+')).toBeInTheDocument()
  })
  it('shows placements before a confirmed rank and progress to the next tier afterward', () => {
    const { rerender } = render(<ChessRankProgress />)
    expect(screen.getByText('Chưa xếp hạng')).toBeInTheDocument()
    expect(screen.getByText('Phân hạng 0/10 trận')).toBeInTheDocument()
    rerender(<ChessRankProgress rating={{ id: 'rating', pool: 'RAPID', rating: 1450, peakRating: 1500, placementPlayed: 10, played: 12, wins: 8, losses: 4, draws: 0 }} />)
    expect(screen.getByText('Kim cương')).toBeInTheDocument()
    expect(screen.getByText('Còn 150 Elo lên Cao thủ.')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '25')
  })
})
