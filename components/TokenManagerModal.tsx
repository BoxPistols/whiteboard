'use client'

import { useCallback, useState } from 'react'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import TokenTable from './tokens/TokenTable'
import { useTokenFiles } from './tokens/useTokenFiles'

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
      <div className="-mx-4 overflow-x-clip px-4">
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
