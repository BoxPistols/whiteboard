import { isRecord } from '../editor/rawValue'
import { normalizeTokensData, readTokensData } from '../tokens/normalizeTokens'
import { createEmptyTokensData } from '../tokens/tokenConstants'
import type { TokensData } from '../tokens/tokenTypes'
import { CloudError } from './cloudError'
import type { CloudBoard, CloudComponent, CloudFile, CloudPage } from './cloudTypes'

// クラウドに置く一覧の読み書き

export const BOARD_FILE = 'board.json'
// 前の版のアプリが読むと内容を失う変え方をするときに、1つ上げる
export const CLOUD_FORMAT = 1
const MAX_LINEAGE = 50

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isEntry = (raw: unknown): raw is Record<string, unknown> & CloudFile =>
  isRecord(raw) &&
  [raw.id, raw.name, raw.rev, raw.file].every((value) => typeof value === 'string') &&
  isTexts(raw.images)

const isPage = (raw: unknown): raw is CloudPage =>
  isEntry(raw) && isTexts(raw.past) && ['string', 'undefined'].includes(typeof raw.notes)

const isComponent = (raw: unknown): raw is CloudComponent =>
  isEntry(raw) && typeof raw.version === 'number'

// readTokensData は、壊れたものだけを除いて読む。1つでも除いていれば、読めなかったものとする
const readAllTokens = (raw: unknown): TokensData | null => {
  const data = readTokensData(raw)
  if (!data || !isRecord(raw)) return null
  const isComplete = (['modes', 'collections', 'tokens'] as const).every((key) => {
    const items = raw[key]
    return Array.isArray(items) && items.length === data[key].length
  })
  return isComplete ? data : null
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// 読めない所が1つでもあれば、そこを消したものとして送り返さないよう、全体を読めなかったものとする
export const readCloudBoard = (text: string): CloudBoard => {
  const raw = parse(text)
  if (!isRecord(raw) || typeof raw.format !== 'number') throw new CloudError('failed')
  if (raw.format > CLOUD_FORMAT) throw new CloudError('newer')
  const { format, rev, seq, lineage, pages, components } = raw
  const tokens = readAllTokens(raw.tokens)
  if (
    typeof rev !== 'string' ||
    typeof seq !== 'number' ||
    !isTexts(lineage) ||
    !Array.isArray(pages) ||
    !pages.every(isPage) ||
    !Array.isArray(components) ||
    !components.every(isComponent) ||
    !tokens
  ) {
    throw new CloudError('failed')
  }
  return { format, rev, seq, lineage, pages, components, tokens: normalizeTokensData(tokens) }
}

// まだ何も置いていない一覧
export const createCloudBoard = (): CloudBoard => ({
  format: CLOUD_FORMAT,
  rev: '',
  seq: 0,
  lineage: [],
  pages: [],
  components: [],
  tokens: normalizeTokensData(createEmptyTokensData()),
})

// previous を書き換えた、次の版の一覧
export const nextCloudBoard = (
  { rev, seq, lineage }: CloudBoard,
  content: Pick<CloudBoard, 'pages' | 'components' | 'tokens'>
): CloudBoard => ({
  format: CLOUD_FORMAT,
  rev: crypto.randomUUID(),
  seq: seq + 1,
  lineage: [rev, ...lineage].slice(0, MAX_LINEAGE),
  ...content,
})

// remote が known より後に書かれたものか。違うときは、known を書いた後に、それを知らない端末が
// 上書きしたか、クラウドの側で消したり前の版に戻したりしている
export const isDescendant = (remote: CloudBoard, known: CloudBoard): boolean => {
  const steps = remote.seq - known.seq
  if (steps === 0) return remote.rev === known.rev
  const recorded = remote.lineage[steps - 1]
  // 長く使っていなかった端末では、記録の残っていない所まで離れていることがある
  return steps > 0 && (recorded === undefined || recorded === known.rev)
}

export const filesOf = ({ pages, components }: CloudBoard): Set<string> =>
  new Set([...pages, ...components].flatMap(({ file, images }) => [file, ...images]))

export const imagesOf = ({ pages, components }: CloudBoard): Set<string> =>
  new Set([...pages, ...components].flatMap(({ images }) => images))
