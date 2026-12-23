'use client'

import { useCallback, useRef, useState } from 'react'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import { runAndFocusResult } from '@/lib/dom/focusReturn'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import ImportModeQuestion from './tokens/ImportModeQuestion'
import TokenTable from './tokens/TokenTable'
import { useTokenFiles } from './tokens/useTokenFiles'

function TokenDialog() {
  const isEmpty = useCanvasStore((s) => withoutRemoved(s.tokensData).tokens.length === 0)
  const { setShowTokenManager, addCollection, addStarterTokens } = useCanvasStore.getState()
  const { inputRef, message, question, exportFile, chooseFile, handleFile } = useTokenFiles()
  const [newId, setNewId] = useState<string | null>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const addStarter = (e: React.MouseEvent) =>
    runAndFocusResult(e.detail, tableRef.current, addStarterTokens)
  const close = useCallback(() => setShowTokenManager(false), [setShowTokenManager])

  return (
    <Dialog
      title={TOKEN_LABELS.panelTitle}
      onClose={close}
      className="max-w-4xl"
      footer={
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {question && <ImportModeQuestion {...question} />}
          {message && (
            <p
              role={message.isError ? 'alert' : 'status'}
              className={`w-full text-sm ${message.isError ? 'text-danger' : 'text-sub'}`}
            >
              {message.text}
            </p>
          )}
          <Button title={TOKEN_LABELS.fileFormat} onClick={chooseFile}>
            {TOKEN_LABELS.importDTCG}
          </Button>
          <Button title={TOKEN_LABELS.fileFormat} onClick={exportFile}>
            {TOKEN_LABELS.exportDTCG}
          </Button>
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
      <div ref={tableRef}>
        <TokenTable newId={newId} onCreate={setNewId} />
      </div>
      {isEmpty && (
        <Button variant="primary" onClick={addStarter} className="mt-3">
          {TOKEN_LABELS.addStarter}
        </Button>
      )}
    </Dialog>
  )
}

// すべてのトークンを表で編集する画面
export default function TokenManagerModal() {
  const isOpen = useCanvasStore((s) => s.showTokenManager)
  return isOpen ? <TokenDialog /> : null
}
