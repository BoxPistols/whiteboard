import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FirebaseFailure } from '@/tests/fakeFirestore'

const auth = vi.hoisted(() => ({
  currentUser: null as { uid: string } | null,
  authStateReady: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
}))
const sdk = vi.hoisted(() => ({ signInWithPopup: vi.fn(), setCustomParameters: vi.fn() }))
vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({})) }))
vi.mock('firebase/auth', () => ({
  initializeAuth: vi.fn(() => auth),
  signInWithPopup: sdk.signInWithPopup,
  GoogleAuthProvider: class {
    setCustomParameters = sdk.setCustomParameters
  },
  indexedDBLocalPersistence: {},
  browserLocalPersistence: {},
  browserPopupRedirectResolver: {},
}))
vi.mock('firebase/firestore/lite', () => ({ getFirestore: vi.fn(() => 'db') }))

const { createStoreOpener, signInFirebase, signOutFirebase } = await import(
  '@/lib/sync/firebaseAccount'
)

beforeEach(() => {
  vi.clearAllMocks()
  auth.currentUser = null
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('サインイン', () => {
  it('初めては選んでもらい、続きなら前のアカウントで始める', async () => {
    sdk.signInWithPopup.mockResolvedValue({ user: { uid: 'taro', email: 'taro@example.com' } })
    expect(await signInFirebase()).toEqual({
      place: 'firebase',
      id: 'taro',
      name: 'taro@example.com',
    })
    expect(sdk.setCustomParameters).toHaveBeenLastCalledWith({ prompt: 'select_account' })
    await signInFirebase('taro@example.com')
    expect(sdk.setCustomParameters).toHaveBeenLastCalledWith({ login_hint: 'taro@example.com' })
  })

  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])(
    '取りやめたら null（%s）',
    async (code) => {
      sdk.signInWithPopup.mockRejectedValueOnce(new FirebaseFailure(code))
      expect(await signInFirebase()).toBeNull()
    }
  )

  it.each([
    ['auth/popup-blocked', 'blocked'],
    ['auth/unauthorized-domain', 'gone'],
    ['auth/operation-not-allowed', 'gone'],
    ['auth/network-request-failed', 'offline'],
    ['auth/internal-error', 'failed'],
  ])('%s は %s', async (code, kind) => {
    sdk.signInWithPopup.mockRejectedValueOnce(new FirebaseFailure(code))
    await expect(signInFirebase()).rejects.toMatchObject({ kind })
  })

  it('サインアウトできる', async () => {
    await signOutFirebase()
    expect(auth.signOut).toHaveBeenCalled()
  })
})

describe('読み書きする口', () => {
  it('前のサインインを読み込むのを待ってから渡す', async () => {
    auth.authStateReady.mockImplementationOnce(async () => {
      auth.currentUser = { uid: 'taro' }
    })
    expect(await createStoreOpener('taro')()).toMatchObject({ db: 'db' })
  })

  it.each([null, { uid: 'hanako' }])('つないだアカウントでなければ、渡さない', async (user) => {
    auth.currentUser = user
    await expect(createStoreOpener('taro')()).rejects.toMatchObject({ kind: 'expired' })
  })
})
