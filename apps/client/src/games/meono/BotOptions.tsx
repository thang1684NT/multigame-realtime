export type Difficulty = 'easy' | 'medium' | 'hard'

export function BotOptions({ difficulty, change }: { difficulty: Difficulty; change: (level: Difficulty) => void }) {
  return <fieldset className="mn-levels"><legend>Độ khó của bot</legend>
    {(['easy', 'medium', 'hard'] as const).map((level, i) => <label key={level}>
      <input type="radio" name="meo-level" value={level} checked={difficulty === level} onChange={() => change(level)} />
      {['Dễ', 'Vừa', 'Khó'][i]}
    </label>)}
  </fieldset>
}
