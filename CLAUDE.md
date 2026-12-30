<!-- claude-memory-sync: auto-generated -->

## グローバル設計方針

# グローバル設計方針

## コンポーネント設計

- 単一責任。1コンポーネント1責務
- Props は必ず型定義。any 禁止
- 副作用は hooks に分離する

## 命名規則

- コンポーネント: PascalCase
- hooks: use プレフィックス
- 定数: UPPER_SNAKE_CASE

## Claude への指示スタイル

- 差分だけ返す。ファイル全体を返さない
- 変更理由を1行コメントで添える
- 選択肢がある場合は推奨を1つ明示してから提示する

## 禁止パターン

- any の使用
- console.log の commit
- ハードコードされた文字列（i18n対象はすべて定数化）

---

## AI チャット汎用パターン

### ハイブリッド AI 戦略（オフライン + オンライン）

- 常にオフライン動作可能: FAQ ローカル検索（Fuse.js ファジーマッチ）
- AI があれば強化: Embedding セマンティック検索 + LLM 生成
- AI エラー時: FAQ フォールバック
- 3層: Semantic Search → Keyword Search → Hardcoded Suggestions

### OpenAI/Gemini デュアル対応

- Gemini は OpenAI 互換エンドポイント (`generativelanguage.googleapis.com/v1beta/openai/`) 経由
- Bearer 認証統一。`model.includes('gemini')` で分岐
- レスポンス抽出: OpenAI標準 / Responses API / Gemini native の3形式を正規化

### Embedding セマンティック検索

- `text-embedding-3-small` (512次元に短縮でコスト削減)
- インメモリ VectorIndex（バッチ100件単位でAPI呼び出し）
- コサイン類似度: `dot / (norm_a * norm_b)`, threshold=0.3, topK=5

### ページ文脈認識パターン

- 現在のページ情報 `{ title, name, description }` をシステムプロンプトに動的注入
- 指示語解決: 「このUI何?」→ 現在ページのコンポーネントを特定
- 応用: ドキュメントビューア等で「現在地」パラメータを渡すだけで同じ仕組みが使える

### ペルソナ検出

- ページシグナル(+2点) + 語彙シグナル(+1点/match) でスコアリング
- 閾値2以上で判定（designer/engineer/unknown）
- ペルソナ別プロンプト拡張を動的注入

### APIキー管理パターン

- ビルド時デフォルト (`import.meta.env`) → ユーザー入力上書き (localStorage)
- モデル互換性チェック（defaultKey 使用時に制限）
- 接続テスト UI

### ショートカット管理

- KeyDown 捕捉 + IME対応 (`e.nativeEvent.isComposing`)
- 修飾キー正規化（Mac: Cmd / Windows: Ctrl 自動判定）
- localStorage 永続化 + リセット機能

## Storybook 汎用パターン

### テーマ切替

- toolbar globalTypes で複数テーマを定義
- `parseThemeValue()` で "dark-scheme" → mode + scheme に分離
- `data-theme-transitioning` 属性で切替トランジション制御（350ms）
- 初回マウントはトランジションなし

### Decorator 多重ラップ

- Emotion ThemeProvider → MUI ThemeProvider → CacheProvider → CssBaseline
- パラメータ制御: noPadding / fullscreenNoPadding / blockLinks
- コンテキスト注入: viewMode 判定で docs 時は特定コンポーネント非表示

### Story カテゴリ設計

- 番号プレフィックス (00-Guide, 01-Philosophy, 02-Tokens, ...) でソート順を制御
- storySort で明示的順序指定

## デザインシステム汎用パターン

### マルチスキーム対応

- ColorSet: { main, dark, light, lighter, contrastText } の統一インターフェース
- lighter スロットをスキーム環境色で上書き（セマンティック色は固有 lighter を保持）
- CSS Variables で Tailwind と MUI を色共有

### CVA (class-variance-authority) パターン

- variant × size のマトリクスで型安全なバリエーション管理
- Tailwind utility + CVA = styled-components 不要
- shadcn/ui 互換の設計

### MUI + Tailwind 共存

- MUI: 複雑な UI コンポーネント（Dialog, DataGrid 等）→ theme.palette トークン参照
- Tailwind: シンプルなコンポーネント（Button, Card）→ CVA + CSS Variables
- tailwind.config で `var(--color-*)` を colors に定義 → テーマ自動切替

### W3C DTCG トークン

- `$value` + `$type` 形式で機械可読
- light/dark を同一ファイルに構造化
- Figma / デザインツール連携可能

### コンポーネントメタデータ

- JSON で name/category/path/variants/sizes/accessibility/prohibited/sample を定義
- AI エージェントがコンポーネント仕様を自動認識可能

## LP 汎用パターン

### framer-motion アニメーション

- `useInView({ once: true })` + stagger (index \* delay) でスクロールトリガー
- `useScroll` + `useTransform` でパララックス効果
- カスタムイージング: `[0.25, 0.1, 0, 1]` でモダンな減速感
- グラデーションオーブ: `radial-gradient` + `blur` + keyframes で有機的な背景

### ダークモード分岐

- `const isDark = theme.palette.mode === 'dark'`
- alpha 値で分岐: dark=0.15, light=0.12（色付きシャドウ）
- bgcolor/borderColor を三項演算子で切替

### ホバー効果統一パターン

- `transition: 'border-color 0.2s ease, box-shadow 0.2s ease'`
- `&:hover: { boxShadow: '0 12px 40px rgba(brand,alpha)', borderColor: 'primary.main' }`
- 全カード系コンポーネントで共通化

### レスポンシブ

- CONTAINER_SX: `{ maxWidth: 1120, mx: 'auto', px: { xs: 2.5, sm: 3, md: 4 } }`
- Grid: `gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }`
- フォント: `fontSize: { xs: '2rem', md: '2.8rem' }`

## モノレポ汎用パターン

### pnpm workspace + Turborepo

- `pnpm-workspace.yaml` でパッケージ定義
- `workspace:*` でルートパッケージを apps から参照
- turbo.json: `dependsOn: ["^build"]` で依存順ビルド、dev は `cache: false, persistent: true`

### 統合ビルド・デプロイ（Vercel）

- ビルドスクリプトで全アプリを `dist/` サブディレクトリに出力
- `vercel.json` の rewrites でパスルーティング（`/app-name/(.*)` → `/app-name/$1`）
- 各アプリは `VITE_BASE_PATH=/app-name/` でビルド

### ポート管理

- デフォルトポートを定数定義
- localStorage で上書き可能（開発者向け設定パネル）
- ポート生存確認: HEAD fetch + timeout → 隣接ポートスキャン
- ローカル/本番リンク自動切替: `isDev ? localhost:PORT : origin + path`

### dev:all 一括起動

- `pnpm dev & pnpm storybook & pnpm -F app1 dev & ... & wait`
- 個別起動: `pnpm --filter app-name dev`

---

<!-- このファイルは claude-memory-sync が管理します -->
<!-- 自由に編集してください。cm コマンドで同期されます -->

## プロジェクト固有の記憶（whiteboard）

# Whiteboard プロジェクト知見

## 保存（`lib/storage.ts`）

- ページ（canvasData とレイヤー）と部品は IndexedDB に保存。localStorage は5MB制限があり、画像（base64）を含むと超える
- `twb-whiteboard` の `pages` ストアに、ページの配列を1レコード（key='all'）で持つ（順序保証）。部品は別レコード
- **DB_VERSION=2 は上げない**。`onupgradeneeded` がストアを作り直すため、保存済みの内容が消える
- 保存は非同期。zustand の set() は同期で、永続化はバックグラウンド。ページ切り替え・タブを隠したときは待たずに保存する
- IndexedDB に書けなかったときは localStorage に控える。`twb-pages-latest` は次に開いたとき最優先、`twb-pages`（前の内容を読めないまま描いた分と、以前の版の保存先）は別ページとして合流
- 閉じる直前の変更は、IndexedDB への書き込みが間に合わない。`keepUnsaved` が `twb-pages-latest` に控え、保存できたら消す
- 最初の読み込みに失敗したら、開き直すまで IndexedDB に書かない（空のボードで上書きしないため）。`pagesInitialized` が true になるまで自動保存もしない
- 容量不足は request の `error` ではなく、transaction の `abort` だけに届く
- 読み取りの transaction では `commit()` を呼ばない。Chrome では、数MBの内容だと結果より先に `complete` が届き、読み込みが終わらなくなる（ディスクに保存するブラウザだけで起きる。Playwright の通常の context では再現しない）
- 2つのタブで開いたときは BroadcastChannel で保存を知らせ合い、このタブで触っていないページを読み直す。同じページをほぼ同時に変えたときは、後から保存した方が残る
- 失敗は `saveErrors`、読み込みの問題は `loadNotice` に入れ、`SaveIndicator` に出す
- Chrome では IndexedDB の1件が約127MBまで。全ページを1件で持つため、写真の合計がこれを超えると保存できない
- ほかの端末との同期は `lib/sync/`。サーバーに置く方式（[Firebase](docs/firebase-sync.md)。`NEXT_PUBLIC_FIREBASE_*` が無ければ画面に出ない）、パソコンのフォルダを選ぶ方式（[しくみ](docs/folder-sync.md)）、OneDrive にサインインする方式（[しくみ](docs/onedrive-sync.md)。`NEXT_PUBLIC_MS_CLIENT_ID` が無ければ画面に出ない）がある。保存先（`CloudFolder`）と、一覧の置き方（`BoardList`）だけが違う
- Firestore の1つの文書は 1MiB まで。中身は縮めて分け、見出し（`files`）と別の所（`parts`）に置く。書き込みは返事だけが届かないことがあり、SDK が同じ処理をやり直すため、自分が書いたものか（`tag`）を先に見る
- Google のサインインの窓は、押してから待たずに開かないと、iPhone で止められる。`signInFirebase` の前に、通信を待つ処理を入れない
- フォルダの方式では、端末ごとに自分の一覧だけを書く。同じファイルを2台で書くと、同期アプリが「競合コピー」を作り、片方の変更が見えなくなる
- フォルダへの鍵（handle）は文字列にできないため、IndexedDB に、選んだフォルダごとに置く（`twb-sync-folder/…`）。許可の確認は、利用者の操作から呼ばないと断られる
- 利用者がページの中身を変える処理は、`Page.rev` が新しくなるようにする（`markPageEdited`。ボードの操作は `usePageSync` が付ける）。付け忘れると、ほかの端末に届かない。色の決め直しなど、利用者の変更でないものには付けない（付けると、ほかの端末の変更と衝突したことになる）
- ページと部品の削除は、`pagesSlice` の `commit` と `commitComponents` を通す。通さないと、クラウドから戻ってくる
- localStorage は `lib/dom/safeStorage.ts` を通す（保存を禁じたブラウザでは、触るだけで例外になる）

## アーキテクチャ

- Next.js 15 + fabric.js 5 + zustand。`lib/store.ts` が `lib/slices/` の slice を合成する
- `lib/`=画面に依存しない処理、`hooks/canvas/`=ボードの操作ごとのフック、`components/`=表示。`useBoard` がフックを有効にする順番には意味がある（コメント参照）
- 操作は `lib/commands/commands.ts` に1つずつ登録し、ボタン・メニュー・キーのどれからも `runCommand(id)` で呼ぶ
- 内容を変える操作は、先に `commitEdits()` を呼ぶ（書いている文字を確定し、記録待ちの履歴を区切る）。`runCommand` は自動で呼ぶため、要るのは `runCommand` を通らないストアの関数だけ。呼んだ後は `get()` を読み直す
- キャンバスを片付ける前に `CANVAS_CLOSE_EVENT` が届く。閉じる直前の保存はここで行う（フックの片付けの順では、先に空になる）
- 操作の結果の短い知らせは `showNotice`、隠れた要素を見える所へ動かすのは `lib/editor/reveal.ts`。ボードの上に浮かせる道具には `data-overlay` を付ける（隠れる分を避けるため）
- 一覧の中のものをつかんで動かすのは `hooks/usePointerDrag.ts`（中身は `lib/dom/dragGesture.ts`）。HTML5 のドラッグ（`draggable`）は指で動かないため使わない。つまみには `DRAG_GRIP_ATTRIBUTE`、運んでいる写しは `components/ui/DragGhost.tsx`
- 画面の色は `app/globals.css` の変数と Tailwind の名前（`bg-panel`, `text-sub` など）で当てる。**Tailwind は `lib/` と `hooks/` を見ない**ため、クラス名は `components/` に書く
- `touch:` は指の端末、`stacked:` は下の道具が1列に収まらない幅で効く variant
- Canvas は `dynamic(..., { ssr: false })` でクライアントのみ
- `app/layout.tsx` に `<head>` を書かない。Netlify が配信時に head へコメントと改行を足し、その改行を React が自分の要素と取り違えて、画面を作り直す（#418）。手元のサーバーでは起きない。title などは `metadata` で出す（こちらは影響を受けない）

## ボードのデータ

- レイヤーの配列は**先頭が最前面**。`FRAME` はレイヤーだけのフォルダ、`SECTION` がボード上のフレーム（所属は `parentId`）
- ハンドルでの変形は寸法だけを変え、線の太さ・角丸・文字の大きさを保つ（`lib/geometry/resize.ts`）。`K` の拡大縮小だけが全部を比例させる
- フレーム・フォルダ・開いたグループの中身は、ボードの重なりでも続けて並べる（`lib/editor/boardStack.ts`）。要素を足した・入れ物を変えた後は `syncLayerOrder` を呼ぶ
- 自動で並べる順は、フレームが `data.layoutOrder` に覚える。変わるのは、ドラッグ・矢印キー・新しく入ったときだけ
- 自動で並べるフレームの中は `settleFrames` が並べ直す。要素の大きさ・並び・表示を変える処理は、最後に呼ぶ
- 並べた要素の上に描いた線は、並びに入れず、載っている要素の ID を `data.markOf` に持たせて一緒に動かす（`lib/frames/marks.ts`）。ID を付け替える処理では、線のつながりと同じく付け替える。位置から毎回決め直すと、要素が重なった間に別の要素へ移る
- 部品は、定義（node と版）と、置いたもの（`data.type: 'instance'`）に分かれる。置いた先の変更は上書きとして別に持ち、定義を直したときに当て直す
- 部品の作り直しは、置いたもの自体は残して中身だけを入れ替える（`rebuildInstance`）。`data.size` には、変えた向きの大きさだけを持つ。部品の中のフレームは `data.frame`
- グループの中の編集は、子をいったんキャンバス直下へ出し、閉じるときに組み直す（`lib/groups/groupEditing.ts`）。保存と履歴は `withClosedGroups` で閉じた形にして書き出す
- 図形・線の文字は `data.label`、線のつながりは `data.connect`（離した点は、相手の中心を0・縁を±1とした `at`）、かぎ形の道筋は `data.elbow`、トークンの参照は `data.tokenRefs`
- モザイク（`data.type: 'mosaic'`）は、描くときに下の内容を読み取る四角（`lib/canvas/mosaic.ts`）。元の内容は JSON に残る。別の紙（キャッシュ）に描くと下を読み取れないため、不透明度は使わせない。SVG では灰色の四角になる
- 選んだものを画像にするときは、掛かっているモザイクを選んでいなくても一緒に描く（`findMosaics`）。外すと、隠した内容が画像に出る
- 色は、画面の明暗ではなく、ボードの明るさ（`getBoardTone`）で決める。選んだ色と、選んだときの明るさを `data` に控え（`lib/editor/chosenColor.ts`）、そこから計算し直す。前の計算結果からは計算しない（往復で色がずれるため）
- 要素がその項目（塗り・角丸など）を持つかは `holdsProperty` で決める
- 消したトークンは、別のタブや読み込みで戻らないよう、印（`isRemoved`）で残す。一覧に出すときは `withoutRemoved` を通す

## fabric.js の注意

- 要素が1つでも作れないと `loadFromJSON` 全体が例外になる。`lib/editor/pageContent.ts` で、壊れた要素だけを除いて開く
- 描画中の例外は、以後の描画をすべて止める
- 要素ごとの下描き（キャッシュ）は、要素が多いと重いため既定で使わない（`lib/canvas/renderHooks.ts`）
- 図形の文字は `text:editing:exited` が canvas に届かない（編集用の要素を先に取り外すため）

## Undo/Redo

- 履歴は、要素ごとの文字列で持つ（`history[].board`。読むときは `readBoard`）。座標は小数6桁まで残す（少ないと、取り消しのたびにずれる）
- 明暗を切り替えたときは、`amendHistory` でいまの記録を置き換える（取り消しの回数を増やさない）
- 履歴はメモリ内のみ（100件・30MBまで）。変更を 300ms まとめて記録し、永続化しない。ページ切り替えで消える
- 復元の途中（`isUndoRedoAction`）は記録しない（読み込みが object:added を発火するため）

## テスト

- vitest + jsdom。canvas の描画機能が無い（`getContext` が null）ため、描画に触るテストは `tests/canvasContext.ts` の代役を使う
- Firebase の読み書きと規則は `pnpm test:firebase` で確かめる（模擬サーバーを起動する。Java が要る。21 で確認）。ふだんのテストには含まれない
- push の前に `.husky/pre-push` が整形・lint・型・ビルドを行う（テストは含まない）。ビルドが `.next` を上書きするため、開発サーバーは起動し直す。`.next` が壊れたら `rm -rf .next`

---

<!-- このファイルは claude-memory-sync が管理します -->
