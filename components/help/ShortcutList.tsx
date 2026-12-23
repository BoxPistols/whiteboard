'use client'

import type { ReactNode } from 'react'
import Button from '@/components/ui/Button'
import { useShortcutRecorder } from '@/hooks/useShortcutRecorder'
import { HELP_LABELS, quote } from '@/lib/editor/labels'
import { canChangeKey, CATEGORY_LABELS, getModifierKeys, getShortcutKeys } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import type { ShortcutCategory } from '@/types'
import KeyButton from './KeyButton'
import Keys from './Keys'

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ShortcutCategory[]
// 並べた札は一緒に押すキーに見えるため、どれか1つを押す矢印は、1つの札に入れる
const ARROWS = '↑↓←→'

interface RowProps {
  label: string
  description?: string
  // 長い知らせを出している間は、行の高さが変わらないよう、名前を詰める
  isTight?: boolean
  children: ReactNode
}

const Row = ({ label, description, isTight, children }: RowProps) => (
  // 変えられないキーは、押せる札と見分けが付くように薄くする
  <li
    title={description}
    className="flex min-h-7 items-center justify-between gap-2 text-sub touch:min-h-11"
  >
    <span className={`min-w-0 text-ink ${isTight ? 'truncate' : ''}`}>{label}</span>
    {children}
  </li>
)

// 矢印キーでの操作。向きごとに分けず、2行にまとめる
const ArrowRows = () => (
  <>
    <Row label={HELP_LABELS.nudge}>
      <Keys names={[ARROWS]} />
    </Row>
    <Row label={HELP_LABELS.nudgeBig}>
      <Keys names={[...getModifierKeys({ shift: true }), ARROWS]} />
    </Row>
  </>
)

// キー操作の一覧。キーを押すと、その場で変えられる
export default function ShortcutList() {
  const shortcuts = useCanvasStore((s) => s.shortcuts)
  const resetShortcuts = useCanvasStore((s) => s.resetShortcuts)
  const { waiting, start } = useShortcutRecorder()
  // 描く道具を選んでいる間は、同じキーが「置く」になる
  const placeShortcut = shortcuts.find((s) => s.action === 'openSelection')
  const message = waiting?.usedBy
    ? `${quote(waiting.usedBy)}${HELP_LABELS.inUse}`
    : HELP_LABELS.waiting

  return (
    <section>
      <div className="flex min-h-8 items-center justify-between gap-4 touch:min-h-11">
        <h3 className="flex-shrink-0 text-sm font-semibold">{HELP_LABELS.keys}</h3>
        {/* 下端に足すと画面の高さが変わり、行がずれて押し間違えるため、見出しの横に出す */}
        {shortcuts.some((s) => s.customKey) ? (
          <Button onClick={resetShortcuts}>{HELP_LABELS.resetKeys}</Button>
        ) : (
          <p className="text-xs text-sub touch:hidden">{HELP_LABELS.keysHint}</p>
        )}
      </div>
      <p role="status" className="sr-only">
        {waiting && message}
      </p>
      <div className="-mb-3 columns-[14rem] gap-x-6 text-sm">
        {CATEGORIES.map((category) => (
          <div key={category} className="break-inside-avoid pb-3">
            <h4 className="flex h-7 items-center text-xs text-sub">{CATEGORY_LABELS[category]}</h4>
            <ul>
              {shortcuts
                .filter((s) => s.category === category && !s.action.startsWith('nudge:'))
                .map((shortcut) => {
                  const isWaiting = waiting?.id === shortcut.id
                  return (
                    <Row
                      key={shortcut.id}
                      label={shortcut.label}
                      description={shortcut.description}
                      isTight={isWaiting}
                    >
                      {canChangeKey(shortcut) ? (
                        <KeyButton
                          shortcut={shortcut}
                          message={isWaiting ? message : undefined}
                          isRefused={isWaiting && !!waiting.usedBy}
                          onStart={start}
                        />
                      ) : (
                        <Keys names={getShortcutKeys(shortcut)} />
                      )}
                    </Row>
                  )
                })}
              {category === 'tools' && placeShortcut && (
                <Row label={HELP_LABELS.place}>
                  <Keys names={getShortcutKeys(placeShortcut)} />
                </Row>
              )}
              {category === 'select' && <ArrowRows />}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
