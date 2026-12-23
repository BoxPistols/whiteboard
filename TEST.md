# テスト

Vitest と Testing Library で、処理と画面の動きを確かめる。

## 実行

```bash
pnpm test                                  # 変更を見張りながら実行
pnpm test --run                            # 1回だけ実行
pnpm test --run lib/__tests__/frames.test.ts   # ファイルを絞る
pnpm test:ui                               # ブラウザで結果を見る
pnpm test:coverage                         # カバレッジを測る
```

push の前に自動で行うのは、整形・lint・型チェック・ビルドまで。テストは含まれず、CI も無いため、変更したら手で実行する。

## 置き場所

| 場所                                                  | 確かめること                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `lib/__tests__/`                                      | 保存・履歴・変形・部品・トークンなど、画面に依存しない処理     |
| `hooks/__tests__/`                                    | ページの読み込みと保存、線のつながりなど、ボードの操作         |
| `components/__tests__/`<br>`components/ui/__tests__/` | 画面の部品。利用者と同じように、押したり入力したりして確かめる |
| `tests/`                                              | 共通の準備（`setup.ts`）と、描画の代役（`canvasContext.ts`）   |

## 書くときの決まり

- **利用者に見える名前で探す**: `screen.getByRole('button', { name: '選択' })` のように、役割と名前で指定する。クラス名や並び順には頼らない
- **操作は userEvent で行う**: `await userEvent.click(button)`
- **状態は、テストごとに戻す**: ストアは1つを共有するため、`beforeEach` で必要な値を入れ直す
- **保存は代わりのものに差し替える**: `vi.mock('../storage', …)`。IndexedDB は jsdom に無い
- **描画に触るときは代役を使う**: jsdom の canvas には描画の機能が無く、`getContext` が `null` を返す。`tests/canvasContext.ts` の `setupCanvasContext()` を呼ぶ。文字の幅は、1文字を文字の大きさと同じ幅として計算する

見た目や、マウス・指での実際の操作は、このテストでは確かめられない。変更したら、ブラウザで動かして確かめる。

## カバレッジの目標

- **関数**: 80%以上
- **行**: 80%以上
- **ブランチ**: 70%以上
