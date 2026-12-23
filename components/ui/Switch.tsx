import { keepBoardFocus } from '@/lib/dom/focus'

interface SwitchProps {
  label: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

// 設定のオン・オフ。行のどこを押しても切り替わる
export default function Switch({ label, isOn, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onMouseDown={keepBoardFocus}
      onClick={() => onChange(!isOn)}
      className="flex min-h-8 w-full items-center justify-between gap-4 rounded text-left text-sm text-ink touch:min-h-11"
    >
      {label}
      <span
        aria-hidden="true"
        className={`flex h-5 w-9 flex-shrink-0 items-center rounded-full p-0.5 transition-colors ${
          isOn ? 'bg-accent' : 'bg-sub/75'
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-white transition-transform ${isOn ? 'translate-x-4' : ''}`}
        />
      </span>
    </button>
  )
}
