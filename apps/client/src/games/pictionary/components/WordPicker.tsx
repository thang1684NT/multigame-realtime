/** Lets the drawer swap the assigned word for one of the other two before drawing. */
export function WordPicker({
  choices,
  current,
  onChoose
}: {
  choices: string[]
  current: string | null
  onChoose: (word: string) => void
}) {
  return (
    <div className="pic-choices" role="group" aria-label="Chọn từ để vẽ">
      <span>Chọn từ để vẽ, rồi đặt bút trong 20 giây</span>
      {choices.map((word) => (
        <button key={word} type="button" aria-pressed={word === current} onClick={() => onChoose(word)}>
          {word}
        </button>
      ))}
    </div>
  )
}
