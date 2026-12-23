// パネルの幅は、文字の大きさが標準（16px）のときの px で持ち、文字を大きくしている人には、その分だけ広げて見せる
const BASE_FONT_SIZE = 16
// 文字を大きくしても、ボードが残るようにする。1枚が画面の幅に占める割合の上限
const MAX_RATIO = 0.4

const textScale = (): number =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) / BASE_FONT_SIZE || 1

export const panelWidthCss = (width: number): string =>
  `min(${width / BASE_FONT_SIZE}rem, ${MAX_RATIO * 100}vw)`

// 画面上の長さ（px）を、持っている幅の値に直す。広げられる上限で止める
export const toPanelWidth = (screenPx: number): number =>
  Math.round(Math.min(screenPx, window.innerWidth * MAX_RATIO) / textScale())

// いま実際に見えている幅の値
export const shownPanelWidth = (width: number): number => toPanelWidth(width * textScale())
