import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Field, Select } from '../src/components/ui/Field'

describe('Themed select keyboard and native form integration', () => {
  it('skips disabled choices, submits the chosen value and closes with Escape', () => {
    const onChange = vi.fn()
    render(<form aria-label="Cấu hình"><Field id="game" label="Trò chơi"><Select id="game" name="game" defaultValue="CARO" onChange={onChange}><option value="CARO">Caro</option><option value="UNO" disabled>Uno</option><option value="CHESS">Cờ vua</option></Select></Field></form>)
    const control = screen.getByRole('combobox', {name:'Trò chơi'})
    fireEvent.keyDown(control, {key:'ArrowDown'})
    fireEvent.keyDown(control, {key:'ArrowDown'})
    fireEvent.keyDown(control, {key:'Enter'})
    expect(control).toHaveTextContent('Cờ vua')
    expect(new FormData(screen.getByRole('form') as HTMLFormElement).get('game')).toBe('CHESS')
    expect(onChange).toHaveBeenCalledTimes(1)
    fireEvent.click(control); expect(control).toHaveAttribute('aria-expanded','true')
    fireEvent.keyDown(control,{key:'Escape'}); expect(control).toHaveAttribute('aria-expanded','false')
  })
})
