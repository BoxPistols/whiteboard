import { fabric } from 'fabric'

// 矢じりを付ける端。none はただの線
export type LineHeads = 'none' | 'end' | 'both'

export const ARROW_HEAD_LENGTH = 15
export const ARROW_HEAD_WIDTH = 12

/**
 * 線・矢印のSVGパス文字列を生成する（ローカル座標系、水平方向）
 */
export const createArrowPathData = (
  length: number,
  headScale = 1,
  heads: LineHeads = 'end'
): string => {
  const halfLen = length / 2
  if (heads === 'none') return `M ${-halfLen} 0 L ${halfLen} 0`
  // 矢印が短い場合、ヘッドサイズを調整
  const hl = Math.min(ARROW_HEAD_LENGTH * headScale, length * 0.4)
  const hw = Math.min(ARROW_HEAD_WIDTH * headScale, length * 0.3) / 2

  // 線の軸: 左端から矢じり手前まで（開いたサブパス → strokeのみ）
  // 矢じり: 三角形（閉じたサブパス → fill + stroke）
  return [
    `M ${heads === 'both' ? hl - halfLen : -halfLen} 0`,
    `L ${halfLen - hl} 0`,
    `M ${halfLen - hl} ${-hw}`,
    `L ${halfLen} 0`,
    `L ${halfLen - hl} ${hw}`,
    'Z',
    ...(heads === 'both'
      ? [`M ${hl - halfLen} ${-hw}`, `L ${-halfLen} 0`, `L ${hl - halfLen} ${hw}`, 'Z']
      : []),
  ].join(' ')
}

/**
 * 矢印Pathオブジェクトを共通オプション付きで生成するファクトリ
 */
export const createArrowObject = (
  pathData: string,
  options: Partial<fabric.IPathOptions>
): fabric.Path => {
  return new fabric.Path(pathData, {
    strokeLineJoin: 'round',
    originX: 'center',
    originY: 'center',
    ...options,
  })
}

/**
 * 画像 dataURL を最大寸法に収まるよう縮小して再エンコードする。
 * 巨大画像をそのまま canvas に持たせると IndexedDB 保存や履歴スナップショットで
 * メモリ枯渇を起こすため、ペースト/ドロップ時にダウンスケールしてから配置する目的で使用する。
 * 最大寸法以下であれば元の dataURL を返す。
 */
export const downscaleImageDataUrl = (
  dataUrl: string,
  maxSize = 1600,
  quality = 0.85
): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const longest = Math.max(img.width, img.height)
      if (longest <= maxSize) {
        resolve(dataUrl)
        return
      }
      const scale = maxSize / longest
      // 極端な縦横比の画像で 0 になると toDataURL が壊れるので最低 1px を保証
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const tmp = document.createElement('canvas')
      tmp.width = w
      tmp.height = h
      const ctx = tmp.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      ctx.drawImage(img, 0, 0, w, h)
      try {
        // JPEG は透明を持てず、透けた所が黒くなる。もともと透明の無い JPEG だけを JPEG で書き出す
        const source = /^data:(image\/[a-z0-9.+-]+)/i.exec(dataUrl)?.[1]?.toLowerCase()
        if (source === 'image/jpeg') resolve(tmp.toDataURL(source, quality))
        else resolve(tmp.toDataURL(source === 'image/webp' ? source : 'image/png'))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
