// canvas シリアライズ時に既定プロパティへ追加で含めるプロパティ。
// fabric v5 の toJSON 既定出力には lock/selectable/evented が含まれないため、
// これらを明示しないとリロード/ページ切替/Undo でロック状態が失われる。
// 全シリアライズ箇所で同一の配列を使い、保存と復元のプロパティ集合を一致させる。
export const CANVAS_SERIALIZE_PROPS = [
  'data',
  'selectable',
  'evented',
  'hasControls',
  'lockMovementX',
  'lockMovementY',
  'lockRotation',
  'lockScalingX',
  'lockScalingY',
]
