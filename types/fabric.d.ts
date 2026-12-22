import 'fabric'

declare module 'fabric' {
  namespace fabric {
    interface Object {
      data?: {
        id?: string // グループ/インスタンスの子要素は持たないことがある
        type?: 'arrow' | 'sticky' | 'instance' // オブジェクトの種別識別子
        headScale?: number // 矢じりの倍率（K ツールでの拡大時のみ変化する）
        lockAspect?: boolean // 縦横比を固定してリサイズする
        stickyMinHeight?: number // 付箋を手動リサイズしたときの最小高さ
        nodeId?: string // コンポーネント内の要素を版をまたいで対応付けるID
        componentId?: string // インスタンスの参照元コンポーネント
        componentVersion?: number // 最後に同期したコンポーネントの版
        overrides?: Record<string, { text?: string; fill?: string; stroke?: string }>
        size?: { width: number; height: number } // インスタンスを手動リサイズしたサイズ
        styleScale?: number // K ツールによるインスタンスの累積倍率
        baseFill?: string // テーマ切り替え用の基本色（fill）
        baseStroke?: string // テーマ切り替え用の基本色（stroke）
        baseTheme?: 'light' | 'dark' // 基本色のテーマ
        stickyColor?: string // 付箋の背景色（自動反転判定等に利用）
        stickyId?: string // 付箋ペアを紐付ける識別子（bg と text で共有）
        stickyRole?: 'bg' | 'text' // 付箋パーツの役割
        // デザイントークン参照（値はトークンID）。data は CANVAS_SERIALIZE_PROPS 経由で
        // 保存/復元/Undo/エクスポートに round-trip するため、参照も自動的に永続化される
        tokenRefs?: {
          fill?: string
          stroke?: string
          strokeWidth?: string
          fontSize?: string
          cornerRadius?: string
        }
      }
    }
    // fabric 5.2+ で Group に追加された `interactive` プロパティを型に含める
    interface IGroupOptions {
      interactive?: boolean
    }
  }
}
