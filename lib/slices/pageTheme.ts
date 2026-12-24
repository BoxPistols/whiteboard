import { LEGACY_MARK, MIGRATED_KEY, VIEWS_STORAGE_KEY } from '../dom/storageKeys'

// 画面の明暗を決め、ページに当てる。
// 画面を描く前にも同じ決まりで動かすため、下の3つは文字列にして HTML に埋め込む（THEME_SCRIPT）。
// 外の値や関数を使うと、埋め込んだ先で動かなくなる。要るものは引数で受け取る

export type Theme = 'light' | 'dark'

export const THEME_KEY = 'twb-theme'

// 選んだ明暗を決めるために読むもの
export const THEME_SOURCE = {
  themeKey: THEME_KEY,
  markKey: MIGRATED_KEY,
  legacyMark: LEGACY_MARK,
  viewsKey: VIEWS_STORAGE_KEY,
}

// 選んだ明暗。まだ選んでいなければ null。
// 以前の版は、選んでいなければ暗い画面だった。その版を使ってきて、この版を初めて開く人は、暗い方を選んだものとする
export const readChosenTheme = (source: typeof THEME_SOURCE): Theme | null => {
  try {
    const saved = localStorage.getItem(source.themeKey)
    if (saved === 'light' || saved === 'dark') return saved
    const isLegacyUser = localStorage.getItem(source.markKey) === source.legacyMark
    return isLegacyUser && !localStorage.getItem(source.viewsKey) ? 'dark' : null
  } catch {
    // 保存を禁じられているブラウザでは、触れただけで例外になる
    return null
  }
}

export const readDeviceTheme = (): Theme =>
  window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'

// 画面の色と、端末が画面の外側に付ける色（theme-color）を変える
export const applyTheme = (theme: Theme, barColor: string): void => {
  const { documentElement, head } = document
  documentElement.classList.remove('dark')
  if (theme === 'dark') documentElement.classList.add('dark')
  const name = 'theme-color'
  const found = head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  const meta = found ?? document.createElement('meta')
  meta.name = name
  meta.content = barColor
  if (!found) head.appendChild(meta)
}

// 画面を描く前に明暗を当てるスクリプト。読み込みの間に、選んでいない方の色が見えないようにする
export const createThemeScript = (barColors: Record<Theme, string>): string => {
  const theme = `(${readChosenTheme})(${JSON.stringify(THEME_SOURCE)})||(${readDeviceTheme})()`
  return `(function(){var theme=${theme};(${applyTheme})(theme,${JSON.stringify(barColors)}[theme])})()`
}
