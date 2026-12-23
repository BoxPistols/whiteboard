'use client'

import { useState, type MouseEventHandler, type ReactNode } from 'react'
import { TrashIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS, type TokenUsageSpec } from '@/lib/tokens/tokenConstants'
import { cleanTokenName, getModeLabel, splitTokenName } from '@/lib/tokens/tokenNames'
import type { DesignToken, ModeId, TokenValue } from '@/lib/tokens/tokenTypes'
import { hasModeDifference } from '@/lib/tokens/tokenValues'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import ModeLabel from './ModeLabel'
import NameInput from './NameInput'
import TokenValueInput from './TokenValueInput'

interface FieldProps {
  label: ReactNode
  children: ReactNode
}

function Field({ label, children }: FieldProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 flex-shrink-0 text-xs text-sub">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

interface TokenEditorProps {
  token: DesignToken
  usage?: TokenUsageSpec
  // 作った直後は、名前をすぐ打てるようにする
  isNaming: boolean
  onRemove: MouseEventHandler<HTMLButtonElement>
}

// トークン1つの名前と値を変える、小窓の中身
export default function TokenEditor({ token, usage, isNaming, onRemove }: TokenEditorProps) {
  const modes = useCanvasStore((s) => withoutRemoved(s.tokensData).modes)
  const { updateToken } = useCanvasStore.getState()
  const { id, name, type, values } = token
  const { prefix, rest } = splitTokenName(name)
  const modeIds = modes.map((mode) => mode.id)
  // 直している途中で値がそろっても、欄の数は変えない
  const [isSplit] = useState(type === 'color' || hasModeDifference(token, modeIds))

  // 用途を表す先頭は、打たなくても残す（別の用途を打ったときは、それを使う）
  const rename = (next: string) => {
    const cleaned = cleanTokenName(next)
    if (!cleaned) return
    updateToken(id, { name: splitTokenName(cleaned).prefix ? cleaned : prefix + cleaned })
  }
  const setValue = (value: TokenValue, targets: ModeId[]) =>
    updateToken(id, {
      values: { ...values, ...Object.fromEntries(targets.map((mode) => [mode, value])) },
    })

  return (
    <div className="space-y-1.5">
      <Field label={TOKEN_LABELS.name}>
        <div className="flex items-center gap-1">
          {prefix && <span className="flex-shrink-0 text-sm text-sub">{prefix}</span>}
          <NameInput label={TOKEN_LABELS.name} value={rest} isNaming={isNaming} onRename={rename} />
        </div>
      </Field>
      {isSplit ? (
        modes.map((mode) => (
          <Field key={mode.id} label={<ModeLabel mode={mode} />}>
            <TokenValueInput
              label={getModeLabel(mode)}
              type={type}
              usage={usage}
              value={values[mode.id]}
              onChange={(value) => setValue(value, [mode.id])}
            />
          </Field>
        ))
      ) : (
        <Field label={TOKEN_LABELS.value}>
          <TokenValueInput
            label={TOKEN_LABELS.value}
            type={type}
            usage={usage}
            value={values[modeIds[0]]}
            onChange={(value) => setValue(value, modeIds)}
          />
        </Field>
      )}
      <div className="border-t border-line pt-1.5">
        {/* ごみ箱の左端を、上の項目名にそろえる */}
        <Button variant="danger" onClick={onRemove} className="-ml-1.5 !px-1.5">
          <TrashIcon size={16} />
          {TOKEN_LABELS.remove}
        </Button>
      </div>
    </div>
  )
}
