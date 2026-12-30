import type { FirebaseApp } from 'firebase/app'
import type { Auth } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore/lite'
import { CloudError, type CloudErrorKind } from './cloudError'

// 自分の Firebase のプロジェクトとのやり取り。同期を使わない人には読み込ませない

type AuthSdk = typeof import('firebase/auth')
type FirestoreSdk = typeof import('firebase/firestore/lite')

export interface FirebaseAuth {
  app: FirebaseApp
  sdk: AuthSdk
  auth: Auth
}

export interface FirebaseStore {
  sdk: FirestoreSdk
  db: Firestore
}

// プロジェクトの設定（docs/firebase-sync.md）。公開してよい値で、読み書きできる人は firestore.rules で絞る
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? ''
const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? ''
// 手元で動かす模擬のサーバーを使うか
const IS_EMULATED = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === 'true'
const EMULATOR_HOST = '127.0.0.1'
const AUTH_EMULATOR_PORT = 9099
const STORE_EMULATOR_PORT = 8080

// 設定していなければ、同期の入口を出さない
export const isFirebaseEnabled = API_KEY !== '' && PROJECT_ID !== ''

const KINDS: Partial<Record<string, CloudErrorKind>> = {
  unauthenticated: 'expired',
  'auth/user-token-expired': 'expired',
  'auth/user-disabled': 'expired',
  'auth/user-not-found': 'expired',
  'auth/invalid-user-token': 'expired',
  'permission-denied': 'denied',
  // サーバーの準備が足りない。データベース・Google のサインイン・開ける URL・API キーの順
  'not-found': 'gone',
  'auth/operation-not-allowed': 'gone',
  'auth/configuration-not-found': 'gone',
  'auth/unauthorized-domain': 'gone',
  'auth/invalid-api-key': 'gone',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'gone',
  // 無料で使える量を超えた
  'resource-exhausted': 'full',
  'auth/popup-blocked': 'blocked',
  // ほかの端末と、同時に書いた
  aborted: 'postponed',
  'failed-precondition': 'postponed',
  unavailable: 'offline',
  'deadline-exceeded': 'offline',
  // 届かなかったとき。理由は分からない
  unknown: 'offline',
  'auth/network-request-failed': 'offline',
  'auth/timeout': 'offline',
}

export const codeOf = (error: unknown): string =>
  error instanceof Error && 'code' in error ? String(error.code) : ''

const toCloudError = (error: unknown): CloudError => {
  if (error instanceof CloudError) return error
  const kind = KINDS[codeOf(error)] ?? 'failed'
  // 準備のどこが足りないかは、画面には出さない
  if (kind === 'failed' || kind === 'gone') console.error('Firebase:', error)
  return new CloudError(kind)
}

export const runFirebase = async <T>(task: () => Promise<T>): Promise<T> => {
  try {
    return await task()
  } catch (error) {
    throw toCloudError(error)
  }
}

// 部品を読み込めないのは、つながっていないとき
const load = <T>(task: Promise<T>): Promise<T> =>
  task.catch(() => {
    throw new CloudError('offline')
  })

// 1度だけ作る。作れなかったときは、次に呼ばれたときに作り直す
const once = <T>(create: () => Promise<T>): (() => Promise<T>) => {
  let made: Promise<T> | null = null
  return () => {
    made ??= create().catch((error: unknown) => {
      made = null
      throw error
    })
    return made
  }
}

export const getFirebaseAuth = once(async (): Promise<FirebaseAuth> => {
  const [{ initializeApp }, sdk] = await load(
    Promise.all([import('firebase/app'), import('firebase/auth')])
  )
  const app = initializeApp({
    apiKey: API_KEY,
    projectId: PROJECT_ID,
    authDomain: `${PROJECT_ID}.firebaseapp.com`,
  })
  const auth = sdk.initializeAuth(app, {
    // 開き直しても、ほかのタブでも、サインインしたままにする
    persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence],
    popupRedirectResolver: sdk.browserPopupRedirectResolver,
  })
  if (IS_EMULATED) {
    const url = `http://${EMULATOR_HOST}:${AUTH_EMULATOR_PORT}`
    sdk.connectAuthEmulator(auth, url, { disableWarnings: true })
  }
  return { app, sdk, auth }
})

export const getFirebaseStore = once(async (): Promise<FirebaseStore> => {
  const [{ app }, sdk] = await Promise.all([
    getFirebaseAuth(),
    load(import('firebase/firestore/lite')),
  ])
  const db = sdk.getFirestore(app)
  if (IS_EMULATED) sdk.connectFirestoreEmulator(db, EMULATOR_HOST, STORE_EMULATOR_PORT)
  return { sdk, db }
})
