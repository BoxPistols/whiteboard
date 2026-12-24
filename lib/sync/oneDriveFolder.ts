import { isRecord } from '../editor/rawValue'
import { CloudError, type CloudErrorKind } from './cloudError'
import type { CloudFolder, CloudItem } from './cloudTypes'

// OneDrive の中の、このアプリ専用のフォルダを読み書きする（Microsoft Graph）。
// 使う許可（Files.ReadWrite.AppFolder）では、このフォルダの外には触れない

const GRAPH_ORIGIN = 'https://graph.microsoft.com/'
const APP_FOLDER = `${GRAPH_ORIGIN}v1.0/me/drive/special/approot`
const LIST_URL = `${APP_FOLDER}/children?$top=200`
// 応えないまま待ち続けないための上限。中身の受け渡しは、遅い回線でも終わるように長くする
const REQUEST_TIMEOUT_MS = 30_000
const CONTENT_TIMEOUT_MS = 300_000

const KINDS: Partial<Record<number, CloudErrorKind>> = {
  401: 'expired',
  403: 'denied',
  404: 'missing',
  409: 'changed',
  412: 'changed',
  // 混み合っているときと、ほかの処理で使われているとき
  423: 'postponed',
  429: 'postponed',
  503: 'postponed',
  504: 'postponed',
  507: 'full',
}

export type GetToken = (options?: { isForced?: boolean }) => Promise<string>

const itemUrl = (name: string): string => `${APP_FOLDER}:/${encodeURIComponent(name)}`

const send = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { cache: 'no-store', ...init, signal: controller.signal })
    // 本文まで受け取ってから、待つのをやめる
    const body = await response.arrayBuffer()
    return new Response(body.byteLength > 0 ? body : null, {
      status: response.status,
      headers: response.headers,
    })
  } catch {
    // 届かなかった理由は分からない。つながっていないものとして、後でやり直す
    throw new CloudError('offline')
  } finally {
    clearTimeout(timer)
  }
}

const toError = ({ status, headers }: Response): CloudError => {
  const seconds = Number(headers.get('Retry-After'))
  return new CloudError(KINDS[status] ?? 'failed', seconds > 0 ? seconds * 1000 : undefined)
}

const readItem = (raw: unknown): CloudItem & { url?: string } => {
  if (!isRecord(raw) || typeof raw.name !== 'string' || typeof raw.eTag !== 'string') {
    throw new CloudError('failed')
  }
  const url = raw['@microsoft.graph.downloadUrl']
  return {
    name: raw.name,
    tag: raw.eTag,
    modifiedAt: Date.parse(String(raw.lastModifiedDateTime)) || 0,
    ...(typeof url === 'string' && { url }),
  }
}

interface RequestOptions {
  timeoutMs?: number
  beforeSend?: () => void
}

export const createOneDriveFolder = (getToken: GetToken): CloudFolder => {
  const request = async (
    url: string,
    init: RequestInit = {},
    { timeoutMs = REQUEST_TIMEOUT_MS, beforeSend }: RequestOptions = {}
  ) => {
    const attempt = async (isForced: boolean) => {
      const headers = { ...init.headers, Authorization: `Bearer ${await getToken({ isForced })}` }
      beforeSend?.()
      return send(url, { ...init, headers }, timeoutMs)
    }
    const first = await attempt(false)
    // 期限の前に使えなくなることがあるため、1回だけ取り直す
    const response = first.status === 401 ? await attempt(true) : first
    if (!response.ok) throw toError(response)
    return response
  }

  // 中身は、短い間だけ使える別の URL から受け取る（Graph の /content は別の場所へ転送するため、
  // 許可を添えたブラウザからの読み込みでは使えない）。この URL には許可を添えない
  const download = async (url: string): Promise<string> => {
    const response = await send(url, {}, CONTENT_TIMEOUT_MS)
    if (!response.ok) throw new CloudError(response.status === 404 ? 'missing' : 'failed')
    return response.text()
  }

  return {
    prepare: async () => {
      await request(APP_FOLDER)
    },
    open: async (name) => {
      try {
        const response = await request(itemUrl(name))
        const { tag, url } = readItem(await response.json())
        if (!url) throw new CloudError('failed')
        return { tag, readText: () => download(url) }
      } catch (error) {
        if (error instanceof CloudError && error.kind === 'missing') return null
        throw error
      }
    },
    write: async (name, text, tag, beforeSend) => {
      const query = tag === null ? '?@microsoft.graph.conflictBehavior=fail' : ''
      const response = await request(
        `${itemUrl(name)}:/content${query}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'text/plain; charset=utf-8', ...(tag && { 'If-Match': tag }) },
          body: text,
        },
        { timeoutMs: CONTENT_TIMEOUT_MS, beforeSend }
      )
      return readItem(await response.json()).tag
    },
    list: async () => {
      const items: CloudItem[] = []
      let next: string | undefined = LIST_URL
      // 許可を添えるため、続きの URL も Graph のものだけをたどる
      while (next?.startsWith(GRAPH_ORIGIN)) {
        const page: unknown = await (await request(next)).json()
        if (!isRecord(page) || !Array.isArray(page.value)) throw new CloudError('failed')
        items.push(...page.value.map(readItem))
        const link = page['@odata.nextLink']
        next = typeof link === 'string' ? link : undefined
      }
      return items
    },
    remove: async (name, tag) => {
      await request(itemUrl(name), { method: 'DELETE', headers: { 'If-Match': tag } })
    },
  }
}
