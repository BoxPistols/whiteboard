// 長すぎる名前は、保存できない端末がある
const MAX_NAME_LENGTH = 80

// 2026-12-23-09-05-30 のような、並べ替えやすい日時
const timestamp = (): string => {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 19).replace(/[T:]/g, '-')
}

// ファイルの名前に使えない文字を除く。先頭の「.」は、隠しファイルになるため除く
const toFileName = (name: string): string =>
  name
    .replace(/[\s\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, MAX_NAME_LENGTH)
    .trim()

// ブラウザの保存先に、ファイルとして保存する。名前を省くと、日時を付けた名前にする
export const downloadBlob = (blob: Blob, extension: string, name = ''): void => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${toFileName(name) || `whiteboard-${timestamp()}`}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}
