import { useRef, useState, type ChangeEvent } from 'react'
import { downloadBlob } from '@/lib/dom/download'
import { useCanvasStore } from '@/lib/store'
import { exportToDTCG, importFromDTCG, type ImportTarget } from '@/lib/tokens/dtcg'
import { describeImport, TOKEN_LABELS } from '@/lib/tokens/tokenConstants'

const EXTENSION = 'tokens.json'

// 読み込みの結果か、読み込む前に確かめること
type FileState =
  | { text: string; isError: boolean }
  // 明暗のどちらの値か分からず、いまある changedCount 個の値を変えるファイル
  | { json: unknown; changedCount: number }

const FAILED: FileState = { text: TOKEN_LABELS.importError, isError: true }

const readTokens = (json: unknown, target?: ImportTarget): FileState => {
  const { tokensData, setTokensData } = useCanvasStore.getState()
  const { importedCount, skippedCount, unclearCount, ...next } = importFromDTCG(
    json,
    tokensData,
    target
  )
  if (importedCount === 0) return FAILED
  if (unclearCount > 0) return { json, changedCount: unclearCount }
  setTokensData(next)
  return { text: describeImport(importedCount, skippedCount), isError: false }
}

const readFile = async (file: File): Promise<FileState> => {
  try {
    return readTokens(JSON.parse(await file.text()))
  } catch {
    return FAILED
  }
}

// トークンの書き出しと読み込み。ファイルを選ぶ欄は、返り値の inputRef を付けて置いておく
export const useTokenFiles = () => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<FileState | null>(null)

  const exportFile = () => {
    const json = JSON.stringify(exportToDTCG(useCanvasStore.getState().tokensData), null, 2)
    downloadBlob(new Blob([json], { type: 'application/json' }), EXTENSION)
  }
  const cancel = () => setState(null)
  const chooseFile = () => {
    cancel()
    inputRef.current?.click()
  }
  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // 同じファイルをもう一度選べるようにする
    e.target.value = ''
    if (file) void readFile(file).then(setState)
  }
  const isAsking = !!state && 'json' in state
  return {
    inputRef,
    message: isAsking ? null : state,
    question: isAsking && {
      changedCount: state.changedCount,
      onChoose: (target: ImportTarget) => setState(readTokens(state.json, target)),
      onCancel: cancel,
    },
    exportFile,
    chooseFile,
    handleFile,
  }
}
