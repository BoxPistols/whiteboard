import { useRef, useState, type ChangeEvent } from 'react'
import { downloadBlob } from '@/lib/dom/download'
import { useCanvasStore } from '@/lib/store'
import { exportToDTCG, importFromDTCG } from '@/lib/tokens/dtcg'
import { describeImport, TOKEN_LABELS } from '@/lib/tokens/tokenConstants'

const EXTENSION = 'tokens.json'

interface FileMessage {
  text: string
  isError: boolean
}

const importFile = async (file: File): Promise<FileMessage> => {
  try {
    const json: unknown = JSON.parse(await file.text())
    const { tokensData, setTokensData } = useCanvasStore.getState()
    const { importedCount, skippedCount, ...next } = importFromDTCG(json, tokensData)
    if (importedCount === 0) return { text: TOKEN_LABELS.importError, isError: true }
    setTokensData(next)
    return { text: describeImport(importedCount, skippedCount), isError: false }
  } catch {
    return { text: TOKEN_LABELS.importError, isError: true }
  }
}

// トークンの書き出しと読み込み。ファイルを選ぶ欄は、返り値の inputRef を付けて置いておく
export const useTokenFiles = () => {
  const inputRef = useRef<HTMLInputElement>(null)
  // 読み込みの結果
  const [message, setMessage] = useState<FileMessage | null>(null)

  const exportFile = () => {
    const json = JSON.stringify(exportToDTCG(useCanvasStore.getState().tokensData), null, 2)
    downloadBlob(new Blob([json], { type: 'application/json' }), EXTENSION)
  }
  const chooseFile = () => {
    setMessage(null)
    inputRef.current?.click()
  }
  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // 同じファイルをもう一度選べるようにする
    e.target.value = ''
    if (file) void importFile(file).then(setMessage)
  }
  return { inputRef, message, exportFile, chooseFile, handleFile }
}
