import 'fabric'
import type { ShapeLabel } from '@/lib/label/labelTypes'
import type { ConnectorEnds } from '@/lib/connectors/connectorTypes'
import type { FrameLayout } from '@/lib/frames/frameTypes'
import type { FrameRole, InstanceOverrides, InstanceSize } from '@/lib/components/componentTypes'
import type { LineHeads } from '@/lib/canvasUtils'
import type { ElbowLine } from '@/lib/geometry/linear'

declare module 'fabric' {
  namespace fabric {
    interface Object {
      data?: {
        id?: string // グループ/インスタンスの子要素は持たないことがある
        // オブジェクトの種別識別子
        type?: 'arrow' | 'sticky' | 'instance' | 'frame' | 'diamond' | 'triangle' | 'mosaic'
        mosaicSize?: number // モザイクの1ますの大きさ（ボード上の px）
        label?: ShapeLabel // 図形の中の文字
        minHeight?: number // 文字に合わせて伸びた図形が、文字が減ったときに戻る高さ
        isCell?: boolean // 貼り付けた表のセルか
        isTight?: boolean // 文字の上下の余白を詰めて、手で低くした図形
        connect?: ConnectorEnds // 線・矢印の両端がつながっている相手
        name?: string // フレームの見出し。部品の中では、利用者が付けた名前
        layout?: FrameLayout // フレーム内の自動配置
        layoutOrder?: string[] // 自動で並べる順（中の要素のID）
        markOf?: string // 自動で並べる要素の上に描いた線・書き込みが載っている、その要素のID
        isHiddenWithCarrier?: boolean // 載っている要素を隠したときに、一緒に隠した書き込み
        frame?: FrameRole // 部品の中にある、フレームだった図形
        elbow?: ElbowLine // かぎ形の線の道筋（未指定はまっすぐ）
        heads?: LineHeads // 矢じりを付ける端（未指定は終点のみ）
        isDashed?: boolean // 破線（間隔は線の太さに合わせて決める）
        isAutoWidth?: boolean // 文字の長さに合わせて幅が伸びる文字
        wrapWidth?: number // 狭い画面で折り返した幅（文字の大きさ 20px のとき。未指定は既定の幅）
        headScale?: number // 矢じりの倍率（K ツールでの拡大時のみ変化する）
        lockAspect?: boolean // 縦横比を固定してリサイズする
        nodeId?: string // コンポーネント内の要素を版をまたいで対応付けるID
        componentId?: string // インスタンスの参照元コンポーネント
        componentVersion?: number // 最後に同期したコンポーネントの版
        variantId?: string // インスタンスが表示しているバリアント
        overrides?: InstanceOverrides
        size?: InstanceSize // インスタンスを手動リサイズしたサイズ（変えた向きだけ）
        styleScale?: number // K ツールによるインスタンスの累積倍率
        baseFill?: string // 選んだ塗りの色。ボードの明暗に合わせた色は、ここから計算する
        baseStroke?: string // 選んだ線の色
        // 色を選んだときの、ボードの明るさ。both は、どちらの明るさでも変えない色
        fillTone?: 'light' | 'dark' | 'both'
        strokeTone?: 'light' | 'dark' | 'both'
        // 塗りと線の明るさを1つで持っていた頃のデータにだけ残る
        baseTheme?: 'light' | 'dark'
        stickyColor?: string // 付箋の背景色（自動反転判定等に利用）
        // 以下3つは、付箋が背景と本文の2要素だった頃の旧データにだけ残る（読込時に1要素へまとめる）
        stickyId?: string
        stickyRole?: 'bg' | 'text'
        stickyMinHeight?: number
        // デザイントークン参照（値はトークンID）。data は CANVAS_SERIALIZE_PROPS 経由で
        // 保存/復元/Undo/エクスポートに round-trip するため、参照も自動的に永続化される
        tokenRefs?: {
          fill?: string
          stroke?: string
          strokeWidth?: string
          fontSize?: string
          cornerRadius?: string
          textFill?: string
        }
      }
    }
    // 型定義に入っていない fabric の関数
    interface IUtil {
      applyTransformToObject(object: Object, transform: number[]): void
    }
    // fabric 5.2+ で Group に追加された `interactive` プロパティを型に含める
    interface IGroupOptions {
      interactive?: boolean
    }
  }
}
