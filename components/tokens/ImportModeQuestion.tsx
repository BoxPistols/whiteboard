import { useRef } from 'react'
import Button from '@/components/ui/Button'
import { MoonIcon, SunIcon } from '@/components/icons'
import { isKeyboardFocus } from '@/lib/dom/focusReturn'
import {
  describeUnclearMode,
  MODE_DARK,
  MODE_LABELS,
  MODE_LIGHT,
  TOKEN_LABELS,
} from '@/lib/tokens/tokenConstants'
import type { ImportTarget } from '@/lib/tokens/dtcg'

interface ImportModeQuestionProps {
  // 値が変わる、いまあるトークンの数
  changedCount: number
  onChoose: (target: ImportTarget) => void
  onCancel: () => void
}

// 明暗のどちらの値か書かれていないファイルが、いまある値を変えるときに、どちらに入れるかを選んでもらう
export default function ImportModeQuestion({
  changedCount,
  onChoose,
  onCancel,
}: ImportModeQuestionProps) {
  const ref = useRef<HTMLDivElement>(null)
  // 答えると、この欄ごと消える。キーで答えたときは、すぐ後ろの部品から続けられるようにする
  const leave = () => {
    const next = ref.current?.nextElementSibling
    if (next instanceof HTMLElement && isKeyboardFocus()) next.focus()
  }
  const choose = (target: ImportTarget) => {
    leave()
    onChoose(target)
  }
  const cancel = () => {
    leave()
    onCancel()
  }
  return (
    <div
      ref={ref}
      role="group"
      aria-label={TOKEN_LABELS.chooseMode}
      className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-line bg-raised p-2 pl-3"
    >
      <p role="alert" className="min-w-0 flex-1 basis-60 text-sm">
        {describeUnclearMode(changedCount)}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => choose(MODE_LIGHT)}>
          <SunIcon size={16} />
          {MODE_LABELS[MODE_LIGHT]}
        </Button>
        <Button onClick={() => choose(MODE_DARK)}>
          <MoonIcon size={16} />
          {MODE_LABELS[MODE_DARK]}
        </Button>
        <Button onClick={() => choose('both')}>{TOKEN_LABELS.bothModes}</Button>
        <Button variant="ghost" onClick={cancel}>
          {TOKEN_LABELS.cancelImport}
        </Button>
      </div>
    </div>
  )
}
