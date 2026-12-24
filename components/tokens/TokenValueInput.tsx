import NumberInput from '@/components/ui/NumberInput'
import type { TokenUsageSpec } from '@/lib/tokens/tokenConstants'
import type { TokenType, TokenValue } from '@/lib/tokens/tokenTypes'
import { toNumber } from '@/lib/tokens/tokenValues'
import TokenColorInput from './TokenColorInput'

interface TokenValueInputProps {
  label: string
  type: TokenType
  // 大きさの範囲は、用途で決まる
  usage?: TokenUsageSpec
  value: TokenValue
  onChange: (value: TokenValue) => void
}

// トークンの値の入力欄。色なら見本と番号、大きさなら数値を出す
export default function TokenValueInput({
  label,
  type,
  usage,
  value,
  onChange,
}: TokenValueInputProps) {
  return type === 'color' ? (
    <TokenColorInput label={label} value={String(value)} onChange={onChange} />
  ) : (
    <NumberInput
      label={label}
      value={toNumber(value)}
      onChange={onChange}
      min={usage?.min ?? 0}
      max={usage?.max}
    />
  )
}
