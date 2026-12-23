// 2026-12-23-09-05-30 のような、並べ替えやすい日時
const timestamp = (): string => {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 19).replace(/[T:]/g, '-')
}

// ブラウザの保存先に、ファイルとして保存する
export const downloadBlob = (blob: Blob, extension: string): void => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `whiteboard-${timestamp()}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}
