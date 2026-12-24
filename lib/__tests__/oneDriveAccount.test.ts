import { beforeEach, describe, expect, it, vi } from 'vitest'

class FakeError extends Error {
  constructor(readonly errorCode: string) {
    super(errorCode)
  }
}
class InteractionRequired extends FakeError {}

const ACCOUNT = { homeAccountId: 'taro', username: 'taro@example.com' }
const app = vi.hoisted(() => ({
  handleRedirectPromise: vi.fn(),
  loginRedirect: vi.fn(),
  getAccount: vi.fn(),
  acquireTokenSilent: vi.fn(),
  clearCache: vi.fn(),
}))
vi.mock('@azure/msal-browser', () => ({
  createStandardPublicClientApplication: vi.fn(async () => app),
  InteractionRequiredAuthError: InteractionRequired,
  CacheLookupPolicy: { RefreshToken: 'refresh', AccessTokenAndRefreshToken: 'both' },
}))

const { createTokenGetter, finishSignIn, isReturningFromSignIn, signIn, signOut } = await import(
  '@/lib/sync/oneDriveAccount'
)
const getToken = createTokenGetter('taro')

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  app.handleRedirectPromise.mockResolvedValue(null)
  app.getAccount.mockReturnValue(ACCOUNT)
  window.location.hash = ''
})

describe('サインイン', () => {
  it('戻ってきたアドレスを見分ける', () => {
    expect(isReturningFromSignIn()).toBe(false)
    window.location.hash = '#code=abc&state=1'
    expect(isReturningFromSignIn()).toBe(true)
    window.location.hash = '#error=access_denied'
    expect(isReturningFromSignIn()).toBe(true)
  })

  it('初めては選んでもらい、続きなら前のアカウントで始める', async () => {
    await signIn()
    expect(app.loginRedirect).toHaveBeenLastCalledWith(
      expect.objectContaining({ prompt: 'select_account' })
    )
    await signIn('taro@example.com')
    expect(app.loginRedirect).toHaveBeenLastCalledWith({
      scopes: ['Files.ReadWrite.AppFolder'],
      loginHint: 'taro@example.com',
    })
  })

  it('アカウントを返す。取りやめたときは null', async () => {
    app.handleRedirectPromise.mockResolvedValueOnce({ account: ACCOUNT })
    expect(await finishSignIn()).toEqual({
      place: 'oneDrive',
      id: 'taro',
      name: 'taro@example.com',
    })
    app.handleRedirectPromise.mockRejectedValueOnce(new FakeError('access_denied'))
    expect(await finishSignIn()).toBeNull()
    app.handleRedirectPromise.mockRejectedValueOnce(new FakeError('state_mismatch'))
    await expect(finishSignIn()).rejects.toMatchObject({ kind: 'failed' })
  })

  it('このブラウザに残した印だけを消す', async () => {
    await signOut('taro')
    expect(app.clearCache).toHaveBeenCalledWith({ account: ACCOUNT })
  })
})

describe('許可', () => {
  it('残っているものを使い、使えなければ取り直す', async () => {
    app.acquireTokenSilent.mockResolvedValue({ accessToken: 'token' })
    expect(await getToken()).toBe('token')
    expect(app.acquireTokenSilent.mock.lastCall?.[0]).toMatchObject({ cacheLookupPolicy: 'both' })
    await getToken({ isForced: true })
    expect(app.acquireTokenSilent.mock.lastCall?.[0]).toMatchObject({
      cacheLookupPolicy: 'refresh',
    })
  })

  it('アカウントの印が消えていたら、期限切れとする', async () => {
    app.getAccount.mockReturnValue(null)
    await expect(getToken()).rejects.toMatchObject({ kind: 'expired' })
  })

  it.each([
    [new InteractionRequired('consent_required'), 'expired'],
    [new FakeError('invalid_grant'), 'expired'],
    [new FakeError('no_network_connectivity'), 'offline'],
    [new FakeError('post_request_failed'), 'offline'],
    [new Error('?'), 'failed'],
  ])('%s は %s', async (error, kind) => {
    app.acquireTokenSilent.mockRejectedValueOnce(error)
    await expect(getToken()).rejects.toMatchObject({ kind })
  })
})
