// 画面の明暗を決め、ページに当てる。
// 画面を描く前にも同じ決まりで動かすため、下の2つは文字列にして HTML に埋め込む（THEME_SCRIPT）。
// 外の値や関数を使うと、埋め込んだ先で動かなくなる。要るものは引数で受け取る

export type Theme = 'light' | 'dark'

export const THEME_KEY = 'twb-theme'

// 選んだ明暗。まだ選んでいないか、保存した値を読めなければ、端末の設定に合わせる
export const readTheme = (key: string): Theme => {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(key)
  } catch {
    // 保存を禁じられているブラウザでは、触れただけで例外になる
  }
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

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
export const createThemeScript = (barColors: Record<Theme, string>): string =>
  `(function(){var theme=(${readTheme})(${JSON.stringify(THEME_KEY)});(${applyTheme})(theme,${JSON.stringify(barColors)}[theme])})()`
