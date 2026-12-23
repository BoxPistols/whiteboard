// 倍率を直す回数の上限
export const MAX_FIT_STEPS = 8
// この差（px）までは、合ったとみなす。数値の欄に出る桁より細かくする
const TOLERANCE = 0.004
// 倍率を変えても長さがほとんど変わらないとみなす、伸び方の割合（全体が伸びるときを 1 とする）
const FLAT_RATIO = 0.01
const MIN_FACTOR = 0.001

// 1つの向きの倍率。次の倍率を見積もるため、最後に試した倍率と、そのときの長さを覚えておく
export interface Dial {
  // 倍率 1 のときの長さ
  full: number
  factor: number
  length: number
  // 倍率を 1 増やしたときに伸びる長さ
  slope: number
  isFlat: boolean
}

export const createDial = (length: number): Dial => {
  const full = Math.max(1, length)
  return { full, factor: 1, length: full, slope: full, isFlat: false }
}

const learn = (dial: Dial, factor: number, length: number): void => {
  const moved = factor - dial.factor
  if (moved !== 0) {
    const slope = (length - dial.length) / moved
    dial.isFlat = slope < dial.full * FLAT_RATIO
    dial.slope = dial.isFlat ? dial.full : slope
  }
  dial.factor = factor
  dial.length = length
}

const estimate = ({ factor, length, slope, isFlat }: Dial, goal: number): number =>
  // 縮めても変わらないときは、ここが限界
  isFlat && goal < length ? factor : Math.max(MIN_FACTOR, factor - length / slope + goal / slope)

// 中の文字や線の太さは伸びないため、倍率を1回掛けただけでは、求めた長さにならない。
// 変形した後の長さを見ながら、求めた長さになるまで倍率を直す。届かないときは、届く所で止める。
// 同じ dials を渡し続けると、前の結果から見積もるため、ほとんど1回で合う
export const fitFactors = (
  dials: Dial[],
  goals: number[],
  apply: (factors: number[]) => number[],
  maxSteps = MAX_FIT_STEPS
): number[] => {
  let factors: number[] = []
  let best = { miss: Infinity, factors }
  for (let step = 0; step < maxSteps; step += 1) {
    const next = dials.map((dial, i) =>
      // 始めの長さへ戻すときは、変えていないのと同じにする。縮めても変わらない要素は、ほかの倍率でも合ってしまう
      step === 0 && Math.abs(goals[i] - dial.full) <= TOLERANCE ? 1 : estimate(dial, goals[i])
    )
    if (step > 0 && next.every((factor, i) => factor === factors[i])) break
    factors = next
    const lengths = apply(factors)
    dials.forEach((dial, i) => learn(dial, factors[i], lengths[i]))
    const miss = lengths.reduce((sum, length, i) => sum + Math.abs(goals[i] - length), 0)
    if (miss <= TOLERANCE) return factors
    // 同じ大きさにしかならないときは、求めた比に近い、先に試した方を残す
    if (miss < best.miss - TOLERANCE) best = { miss, factors }
  }
  // 次は、求めた比から見積もり直す
  dials.forEach((dial) => Object.assign(dial, createDial(dial.full)))
  if (best.factors !== factors) apply(best.factors)
  return best.factors
}
