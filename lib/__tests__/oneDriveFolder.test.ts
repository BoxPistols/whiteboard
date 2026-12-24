import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudError } from '@/lib/sync/cloudError'
import { createOneDriveFolder } from '@/lib/sync/oneDriveFolder'

const ITEM = {
  name: 'board.json',
  eTag: 'tag-1',
  lastModifiedDateTime: '2026-01-01T00:00:00Z',
  '@microsoft.graph.downloadUrl': 'https://files.example/1',
}
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers })

const fetchMock = vi.fn<typeof fetch>()
const getToken = vi.fn(async ({ isForced = false } = {}) => (isForced ? 'new' : 'old'))
const folder = createOneDriveFolder(getToken)
const callOf = (index: number) => {
  const [url, init = {}] = fetchMock.mock.calls[index]
  return { url: String(url), init, headers: new Headers(init.headers) }
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('読む', () => {
  it('中身は別の URL から受け取り、そこには許可を添えない', async () => {
    fetchMock.mockResolvedValueOnce(json(ITEM)).mockResolvedValueOnce(new Response('中身'))
    const item = await folder.open('board.json')
    expect(item?.tag).toBe('tag-1')
    expect(await item?.readText()).toBe('中身')
    expect(callOf(0).url).toBe(
      'https://graph.microsoft.com/v1.0/me/drive/special/approot:/board.json'
    )
    expect(callOf(0).headers.get('Authorization')).toBe('Bearer old')
    expect(callOf(1).url).toBe('https://files.example/1')
    expect(callOf(1).headers.has('Authorization')).toBe(false)
  })

  it('無ければ null', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 404))
    expect(await folder.open('board.json')).toBeNull()
  })

  it('一覧は、続きがあればたどる。Graph 以外の URL には許可を送らない', async () => {
    const next = 'https://graph.microsoft.com/v1.0/next'
    fetchMock
      .mockResolvedValueOnce(json({ value: [ITEM], '@odata.nextLink': next }))
      .mockResolvedValueOnce(
        json({ value: [{ ...ITEM, name: 'b' }], '@odata.nextLink': 'https://evil.example/' })
      )
    expect((await folder.list()).map(({ name }) => name)).toEqual(['board.json', 'b'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('書く・消す', () => {
  it('許可を受け取るのを待った後、送る直前に、やめられる', async () => {
    const beforeSend = vi.fn(() => {
      expect(getToken).toHaveBeenCalled()
      throw new CloudError('changed')
    })
    await expect(folder.write('board.json', '本文', 'tag-1', beforeSend)).rejects.toMatchObject({
      kind: 'changed',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('読んだときから変わっていないときだけ書く', async () => {
    fetchMock.mockResolvedValueOnce(json({ ...ITEM, eTag: 'tag-2' }))
    expect(await folder.write('board.json', '本文', 'tag-1')).toBe('tag-2')
    expect(callOf(0).url).toMatch(/approot:\/board\.json:\/content$/)
    expect(callOf(0).init).toMatchObject({ method: 'PUT', body: '本文' })
    expect(callOf(0).headers.get('If-Match')).toBe('tag-1')
  })

  it('まだ無いはずのものは、先に作られていたら上書きしない', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 409))
    await expect(folder.write('board.json', '本文', null)).rejects.toMatchObject({
      kind: 'changed',
    })
    expect(callOf(0).url).toContain('conflictBehavior=fail')
  })

  it('消すときも、変わっていないものだけにする', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await folder.remove('a.json', 'tag-1')
    expect(callOf(0).init.method).toBe('DELETE')
    expect(callOf(0).headers.get('If-Match')).toBe('tag-1')
  })
})

describe('できなかったとき', () => {
  it.each([
    [401, 'expired'],
    [403, 'denied'],
    [412, 'changed'],
    [429, 'postponed'],
    [500, 'failed'],
    [503, 'postponed'],
    [507, 'full'],
  ])('%i は %s', async (status, kind) => {
    fetchMock.mockImplementation(async () => json({}, status))
    await expect(folder.prepare()).rejects.toMatchObject({ kind })
  })

  it('届かなければ、つながっていないものとする', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(folder.prepare()).rejects.toMatchObject({ kind: 'offline' })
  })

  it('許可が使えなくなっていたら、1回だけ取り直す', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({}))
    await folder.prepare()
    expect(callOf(1).headers.get('Authorization')).toBe('Bearer new')
    fetchMock.mockImplementation(async () => json({}, 401))
    await expect(folder.prepare()).rejects.toMatchObject({ kind: 'expired' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('混み合っているときは、言われた時間だけ待つ', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 429, { 'Retry-After': '7' }))
    await expect(folder.prepare()).rejects.toMatchObject({
      kind: 'postponed',
      retryAfterMs: 7000,
    })
  })
})
