'use client'

import { useCallback, useState } from 'react'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import TokenTable from './tokens/TokenTable'
import { useTokenFiles } from './tokens/useTokenFiles'

// 入力の取り消し（Esc）で一覧の画面まで閉じたり、色を選ぶ小窓の中の移動（Tab）で
// 一覧の先頭へ戻ったりしないようにする
const keepInside = (e: React.KeyboardEvent<HTMLElement>) => {
  const { key, target, currentTarget } = e
  const isTyping = target instanceof HTMLInputElement
  const isInFloating = !currentTarget.contains(target as Node)
  if ((key === 'Escape' && isTyping) || (key === 'Tab' && isInFloating)) e.stopPropagation()
  if (!isTyping || (key !== 'Enter' && key !== 'Escape')) return
  // 入力を終えた欄からはフォーカスが外れる。次の Tab で先頭へ戻らないよう、その場所に残す
  const cell = target.closest<HTMLElement>('[role=cell]')
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) cell?.focus({ preventScroll: true })
  })
}

function TokenDialog() {
  const isEmpty = useCanvasStore((s) => s.tokensData.tokens.length === 0)
  const { setShowTokenManager, addCollection, addStarterTokens } = useCanvasStore.getState()
  const { inputRef, message, exportFile, chooseFile, handleFile } = useTokenFiles()
  const [newId, setNewId] = useState<string | null>(null)
  const close = useCallback(() => setShowTokenManager(false), [setShowTokenManager])

  return (
    <Dialog
      title={TOKEN_LABELS.panelTitle}
      onClose={close}
      className="max-w-4xl"
      footer={
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {message && (
            <p
              role={message.isError ? 'alert' : 'status'}
              className={`w-full text-sm ${message.isError ? 'text-danger' : 'text-sub'}`}
            >
              {message.text}
            </p>
          )}
          <Button onClick={chooseFile}>{TOKEN_LABELS.importDTCG}</Button>
          <Button onClick={exportFile}>{TOKEN_LABELS.exportDTCG}</Button>
          <Button
            className="ml-auto"
            onClick={() => setNewId(addCollection(TOKEN_LABELS.newCollectionName))}
          >
            {TOKEN_LABELS.addCollection}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".json,.tokens,application/json"
            aria-label={TOKEN_LABELS.importDTCG}
            onChange={handleFile}
            className="hidden"
          />
        </div>
      }
    >
      {/* 長い名前の説明（見えていなくても幅を取る）で、横に動かないようにする */}
      <div onKeyDown={keepInside} className="-mx-4 overflow-x-clip px-4">
        <TokenTable newId={newId} onCreate={setNewId} />
        {isEmpty && (
          <Button variant="primary" onClick={addStarterTokens} className="mt-3">
            {TOKEN_LABELS.addStarter}
          </Button>
        )}
      </div>
    </Dialog>
  )
}

// すべてのトークンを表で編集する画面
export default function TokenManagerModal() {
  const isOpen = useCanvasStore((s) => s.showTokenManager)
  return isOpen ? <TokenDialog /> : null
}
