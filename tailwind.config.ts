import type { Config } from 'tailwindcss'
import plugin from 'tailwindcss/plugin'

// 色の値は app/globals.css に置き、ここでは名前だけを付ける（bg-panel/80 のように濃さも指定できる）
const token = (name: string) => `oklch(var(--${name}) / <alpha-value>)`

const config: Config = {
  darkMode: 'class',
  // 指の端末では、押した後も hover の見た目が残るため、マウスのある端末だけに当てる
  future: { hoverOnlyWhenSupported: true },
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        board: token('board'),
        panel: token('panel'),
        raised: token('raised'),
        hover: token('hover'),
        line: token('line'),
        ink: token('ink'),
        sub: token('sub'),
        accent: {
          DEFAULT: token('accent'),
          hover: token('accent-hover'),
          ink: token('accent-ink'),
        },
        // キー操作でいまいる所と、書いている欄の枠
        focus: token('focus'),
        component: token('component'),
        danger: token('danger'),
      },
      boxShadow: {
        // ボードの上に浮く部品（ツールバー、操作バー、メニュー）
        float:
          '0 0 0 1px rgb(0 0 0 / 0.06), 0 2px 4px rgb(0 0 0 / 0.06), 0 6px 20px rgb(0 0 0 / 0.1)',
      },
    },
  },
  plugins: [
    plugin(({ addVariant }) => {
      // 指で操作する端末だけに当てる見た目（押せる範囲を広げるなど）
      addVariant('touch', '@media (pointer: coarse)')
      // 画面の下の道具が1列に収まらない幅（ツールバー、表示の操作、余白の合計より狭い）。
      // 指で操作する端末では、ボタンが大きい分だけ早く切り替える。文字を大きくしたときも切り替わるよう、rem で測る
      addVariant('stacked', [
        '@container (max-width: 47rem)',
        '@media (pointer: coarse) { @container (max-width: 52rem) }',
      ])
    }),
  ],
}
export default config
