// 外から来た、形の分からない値を調べる

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isPoint = (value: unknown): value is { x: number; y: number } =>
  isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y)
