import { CloudError } from './cloudError'
import type { CloudAccount } from './cloudTypes'
import {
  codeOf,
  getFirebaseAuth,
  getFirebaseStore,
  runFirebase,
  type FirebaseStore,
} from './firebaseClient'

// Google アカウントのサインイン。小さな窓を開いて済ませ、この画面からは離れない。
// 画面を移す方式は、Safari が別のサイトの記録を読ませないため、戻ってきても続けられない

// 利用者が窓を閉じたか、別の窓を開き直した
const CANCELLED_CODES = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
]

// 窓は、ボタンを押してすぐに開かないと、ブラウザに止められる。押す前に、部品を読み込んでおく
export const prepareFirebaseSignIn = (): void => {
  // できなければ、押したときにもう一度読み込む
  getFirebaseAuth().catch(() => undefined)
}

// 取りやめたら null。name は、前に使っていたアカウント。続きなら、選び直さずに済む
export const signInFirebase = (name?: string): Promise<CloudAccount | null> =>
  runFirebase(async () => {
    const { sdk, auth } = await getFirebaseAuth()
    const provider = new sdk.GoogleAuthProvider()
    provider.setCustomParameters(name ? { login_hint: name } : { prompt: 'select_account' })
    try {
      const { user } = await sdk.signInWithPopup(auth, provider)
      return { place: 'firebase', id: user.uid, name: user.email ?? user.displayName ?? user.uid }
    } catch (error) {
      if (CANCELLED_CODES.includes(codeOf(error))) return null
      throw error
    }
  })

// このアプリからだけサインアウトする。Google のほかのサービスには関わらない
export const signOutFirebase = (): Promise<void> =>
  runFirebase(async () => (await getFirebaseAuth()).auth.signOut())

export type OpenFirebaseStore = () => Promise<FirebaseStore>

// accountId でサインインしているときだけ、読み書きする口を渡す
export const createStoreOpener =
  (accountId: string): OpenFirebaseStore =>
  async () => {
    const { auth } = await getFirebaseAuth()
    // 開いてすぐは、前のサインインをまだ読み込んでいない
    await auth.authStateReady()
    if (auth.currentUser?.uid !== accountId) throw new CloudError('expired')
    return getFirebaseStore()
  }
