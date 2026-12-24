import { fabric } from 'fabric'

type PathCommand = (string | number)[]

interface PathInternals {
  path: PathCommand[]
}

interface DimensionSetter {
  _setPositionDimensions: (options: object) => void
}

const PRECISION = 100

const round = (value: string | number): string | number =>
  typeof value === 'number' ? Math.round(value * PRECISION) / PRECISION : value

// 手描きの線の座標を、小数2桁に丸める。見た目は変わらず、保存と取り消しの控えが小さくなる
export const roundPenPath = (line: fabric.Path): void => {
  const internals = line as unknown as PathInternals
  internals.path = internals.path.map((command) => command.map(round))
  // 丸めた座標から大きさを測り直す（開き直したときに測る大きさと、ずれないようにするため）
  const { _setPositionDimensions: measure } = fabric.Polyline
    .prototype as unknown as DimensionSetter
  measure.call(line, {})
}
