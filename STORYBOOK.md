# Storybook

画面の部品を、アプリから切り離して1つずつ見る。

```bash
pnpm storybook        # http://localhost:6006 で開く
pnpm build-storybook  # storybook-static/ に書き出す
```

## 分類

| 分類       | 置き場所               | 内容                                                               |
| ---------- | ---------------------- | ------------------------------------------------------------------ |
| UI         | `components/ui/`       | ボタン、入力欄、メニュー、小窓など、どの画面でも使う部品           |
| Color      | `components/color/`    | 色の見本と、色を選ぶ小窓                                           |
| Controls   | `components/controls/` | 線・文字・並べ方など、選んだ要素の設定を変える部品                 |
| Board      | `components/board/`    | ボードの上に浮かせる道具（メニュー、ページの切り替え、ズームなど） |
| Components | `components/`          | ツールバー、左右のパネル、使い方の画面、アイコンの一覧             |

## 書き方

部品の隣に `部品名.stories.tsx` を置く。

```tsx
import type { Meta, StoryObj } from '@storybook/nextjs'
import Switch from './Switch'

const meta = {
  title: 'UI/Switch',
  component: Switch,
  args: { label: 'グリッド', isOn: true, onChange: () => {} },
} satisfies Meta<typeof Switch>

export default meta
type Story = StoryObj<typeof meta>

export const On: Story = {}
export const Off: Story = { args: { isOn: false } }
```

ストアやボードに触る部品は、`.storybook/decorators.tsx` の道具で準備する。

| 道具                     | 使うとき                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| `withCanvasStore(state)` | 選んでいる要素やページなど、画面の状態を決めて見せる                  |
| `withBoard`              | 本物のボードを下に敷く                                                |
| `withFloatingBar`        | 操作バーに入る部品を、バーの中に置いて見せる                          |
| `openByClick(name)`      | ボタンを押して、メニューや小窓が開いたところを見せる（`play` に渡す） |
| `ownFrame(height)`       | 説明のページで、状態の違う story を別々の枠に分ける                   |

明るさは、上のツールバーの「画面の明るさ」で切り替える（どの story も、明暗の両方で見られる）。色は `app/globals.css` の名前付きの色だけを使い、`dark:` では分けない。
