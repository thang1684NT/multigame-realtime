import type { PlayerInfo } from '@multigame/contracts'
import { XIANGQI_RANKS, xiangqiRank } from '@multigame/contracts/xiangqi'
import { Field, Select } from '../../components/ui/Field'

export function xiangqiPlayerName(player: PlayerInfo) {
  return player.isBot ? `BOT · ${xiangqiRank(player.rating ?? player.botElo ?? 800).label}` : player.nickname
}

export function XiangqiBotPicker({ value, onChange, id = 'xq-bot-level' }: { value: number; onChange: (value: number) => void; id?: string }) {
  return <Field id={id} label="Mức bot"><Select id={id} value={value} onChange={event => onChange(Number(event.target.value))}>
    {XIANGQI_RANKS.map((rank, index) => <option key={rank.key} value={index === 0 ? 500 : rank.max === null ? 3000 : rank.min}>{rank.label}</option>)}
  </Select></Field>
}
