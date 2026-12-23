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
 * クライアント座標をキャンバス座標に変換する
 */
export const getCanvasPointer = (e: MouseEvent | TouchEvent, canvas: fabric.Canvas) => {
  let clientX: number, clientY: number

  if ('touches' in e) {
    // 指を離したときは touches が空になるため、離れた指の位置を使う
    const touch = e.touches[0] ?? e.changedTouches[0]
    if (!touch) return { x: 0, y: 0 }
    clientX = touch.clientX
    clientY = touch.clientY
  } else if ('clientX' in e) {
    clientX = e.clientX
    clientY = e.clientY
  } else {
    return { x: 0, y: 0 }
  }

  const canvasElement = canvas.getElement()
  const rect = canvasElement.getBoundingClientRect()
  const vpt = canvas.viewportTransform || [1, 0, 0, 1, 0, 0]
  const zoom = canvas.getZoom()

  return {
    x: (clientX - rect.left - vpt[4]) / zoom,
    y: (clientY - rect.top - vpt[5]) / zoom,
  }
}

/**
 * オブジェクトの中心座標を取得
 */
export const getObjectCenter = (obj: fabric.Object) => {
  const center = obj.getCenterPoint()
  return { x: center.x, y: center.y }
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
        // PNG / WebP はアルファチャネルを持ち得るため、JPEG 化すると透過部分が
        // 黒/白で塗り潰されてしまう。元のフォーマットを保ってロスレスを優先し、
        // JPEG 由来（または不明）の写真系のみ JPEG 再エンコードでサイズ削減を狙う
        const mimeMatch = /^data:(image\/[a-z0-9.+-]+)/i.exec(dataUrl)
        const srcMime = mimeMatch?.[1]?.toLowerCase()
        const preserveAlpha = srcMime === 'image/png' || srcMime === 'image/webp'
        const outMime = preserveAlpha ? srcMime! : 'image/jpeg'
        const out = preserveAlpha ? tmp.toDataURL(outMime) : tmp.toDataURL(outMime, quality)
        resolve(out)
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
