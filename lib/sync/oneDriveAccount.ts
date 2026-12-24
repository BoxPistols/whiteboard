import type { IPublicClientApplication } from '@azure/msal-browser'
import { CloudError, type CloudErrorKind } from './cloudError'
import type { CloudAccount } from './cloudTypes'
import type { GetToken } from './oneDriveFolder'

// Microsoft アカウントのサインイン（MSAL）。画面を Microsoft のページへ移し、済むと戻ってくる

type Msal = typeof import('@azure/msal-browser')

interface Client {
  msal: Msal
  app: IPublicClientApplication
}

// 登録したアプリの ID（docs/onedrive-sync.md）。公開してよい値で、秘密の鍵は使わない
const CLIENT_ID = process.env.NEXT_PUBLIC_MS_CLIENT_ID ?? ''
// 個人のアカウントと、職場・学校のアカウントのどちらも使える
const AUTHORITY = 'https://login.microsoftonline.com/common'
// このアプリ専用のフォルダだけを読み書きする許可。ほかのファイルには触れない
const SCOPES = ['Files.ReadWrite.AppFolder']
const TOKEN_TIMEOUT_MS = 30_000

// 利用者が、Microsoft の画面で取りやめた
const CANCELLED_CODES = ['access_denied', 'user_cancelled']
const EXPIRED_CODES = ['invalid_grant', 'no_account_error']
const OFFLINE_CODES = [
  'no_network_connectivity',
  'network_error',
  'post_request_failed',
  'get_request_failed',
  'endpoints_resolution_error',
]

// ID を設定していなければ、同期の入口を出さない
export const isOneDriveEnabled = CLIENT_ID !== ''

let client: Promise<Client> | null = null

const createClient = async (): Promise<Client> => {
  let msal: Msal
  try {
    // 同期を使わない人には読み込ませない
    msal = await import('@azure/msal-browser')
  } catch {
    throw new CloudError('offline')
  }
  const app = await msal.createStandardPublicClientApplication({
    auth: { clientId: CLIENT_ID, authority: AUTHORITY, redirectUri: window.location.origin },
    // 開き直しても、ほかのタブでも、サインインしたままにする
    cache: { cacheLocation: 'localStorage' },
  })
  return { msal, app }
}

// 作れなかったときは、次に呼ばれたときに作り直す
const getClient = (): Promise<Client> => {
  client ??= createClient().catch((error: unknown) => {
    client = null
    throw error
  })
  return client
}

const codeOf = (error: unknown): string =>
  error instanceof Error && 'errorCode' in error ? String(error.errorCode) : ''

const toCloudError = (error: unknown, msal?: Msal): CloudError => {
  if (error instanceof CloudError) return error
  const code = codeOf(error)
  const isExpired =
    EXPIRED_CODES.includes(code) || (!!msal && error instanceof msal.InteractionRequiredAuthError)
  const kind: CloudErrorKind = isExpired
    ? 'expired'
    : OFFLINE_CODES.includes(code)
      ? 'offline'
      : 'failed'
  if (kind === 'failed') console.error('Microsoft account:', error)
  return new CloudError(kind)
}

const run = async <T>(task: (client: Client) => Promise<T>): Promise<T> => {
  let current: Client | undefined
  try {
    current = await getClient()
    return await task(current)
  } catch (error) {
    throw toCloudError(error, current?.msal)
  }
}

const withTimeout = async <T>(task: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CloudError('offline')), TOKEN_TIMEOUT_MS)
  })
  try {
    return await Promise.race([task, timeout])
  } finally {
    clearTimeout(timer)
  }
}

// Microsoft の画面から戻ってきたところか
export const isReturningFromSignIn = (): boolean => /[#&](code|error)=/.test(window.location.hash)

// 戻ってきたときの続き。サインインしたアカウントを返す。取りやめていたら null
export const finishSignIn = (): Promise<CloudAccount | null> =>
  run(async ({ app }) => {
    try {
      const account = (await app.handleRedirectPromise())?.account
      if (!account) return null
      return { place: 'oneDrive', id: account.homeAccountId, name: account.username }
    } catch (error) {
      if (CANCELLED_CODES.includes(codeOf(error))) return null
      throw error
    }
  })

// name は、前に使っていたアカウント。続きなら、選び直さずに済む
export const signIn = (name?: string): Promise<void> =>
  run(async ({ app }) => {
    // 前のサインインを途中でやめていると、始められないため、片付けてから移る
    await app.handleRedirectPromise().catch(() => null)
    await app.loginRedirect({
      scopes: SCOPES,
      ...(name ? { loginHint: name } : { prompt: 'select_account' }),
    })
  })

// このブラウザに残した印だけを消す。Microsoft のほかのサービスからはサインアウトしない
export const signOut = (accountId: string): Promise<void> =>
  run(async ({ app }) => {
    const account = app.getAccount({ homeAccountId: accountId })
    if (account) await app.clearCache({ account })
  })

export const createTokenGetter =
  (accountId: string): GetToken =>
  ({ isForced = false } = {}) =>
    run(async ({ msal, app }) => {
      const account = app.getAccount({ homeAccountId: accountId })
      if (!account) throw new CloudError('expired')
      const { RefreshToken, AccessTokenAndRefreshToken } = msal.CacheLookupPolicy
      const result = await withTimeout(
        app.acquireTokenSilent({
          scopes: SCOPES,
          account,
          cacheLookupPolicy: isForced ? RefreshToken : AccessTokenAndRefreshToken,
        })
      )
      return result.accessToken
    })
