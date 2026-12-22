# The White Board

Figmaの複雑さを排除し、本質的な描画・ホワイトボード機能に集中した高速・軽量ツール。
Claude Code Agentとの連携に最適化されたAIフレンドリーなアーキテクチャ。

## 主要機能

- 描画ツール（矩形、円、線、鉛筆、矢印）
- オブジェクトの色・サイズ・プロパティ編集（縦横比の固定に対応）
- コンポーネント（登録・配置・一括更新・インスタンスごとの上書き・切り離し）
- デザイントークン（色・角丸・線幅・文字サイズ、ライト/ダーク別の値、DTCG 形式の入出力）
- レイヤー管理（表示/非表示、ロック、並び替え、グループ化）
- 複数ページ対応とページノート
- Undo/Redo履歴管理
- グリッド表示とスナップ
- ダークモード対応
- キーボードショートカットのカスタマイズ
- JSON/SVG/PNGの書き出し、JSONの読み込み（コンポーネントとトークンを含む）
- IndexedDBによる自動保存

## 操作の要点

- **リサイズと拡大縮小は別の操作**: ハンドルのドラッグは寸法だけを変え、線幅・矢じり・角丸・文字サイズは保つ。`K` を押すと拡大縮小になり、すべてが比例する
- **縦横比**: Shift を押しながらドラッグするか、プロパティの鎖アイコンで固定する
- **線・矢印**: 両端のハンドルで端点を動かす（Shift で45度刻み）
- **コンポーネント**: 選択して `⌥⌘K` で登録し、左の「アセット」からクリックかドラッグで配置する。「編集」→「完了」で、全ページのインスタンスに反映される
- **トークン**: 左の「トークン」で値をクリックすると、選択中の要素に適用される

## セットアップ

```bash
pnpm install
pnpm dev
```

ブラウザで `http://localhost:3290` を開く。

## 利用可能なコマンド

```bash
pnpm dev            # 開発サーバー起動（ポート3290）
pnpm build          # プロダクションビルド
pnpm lint           # ESLintチェック
pnpm lint:fix       # ESLint自動修正
pnpm format         # Prettierフォーマット
pnpm format:check   # フォーマットチェック
pnpm type-check     # TypeScript型チェック
pnpm fix            # フォーマット + lint修正
pnpm test           # テスト実行
pnpm test:ui        # テストUI
pnpm test:coverage  # カバレッジ計測
pnpm storybook      # Storybook起動
```

## 技術スタック

- **Next.js 15** - Reactフレームワーク
- **TypeScript** - 型安全性
- **fabric.js** - キャンバス描画ライブラリ
- **Zustand** - 軽量状態管理
- **Tailwind CSS** - ユーティリティファーストCSS

## コード品質

- TypeScript strict mode
- ESLint + Prettier設定済み
- Vitest + Testing Libraryによるテスト
- Husky + lint-stagedによるコミット前チェック
- Storybookによるコンポーネントカタログ
