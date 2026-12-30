import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  type Auth,
  type UserCredential,
} from 'firebase/auth'
import * as sdk from 'firebase/firestore/lite'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createFirebaseFolder } from '@/lib/sync/firebaseFolder'
import { canvasOf, Device } from '../cloudDevices'

// 本物と同じ規則（firestore.rules）で動く模擬サーバーに、本物の SDK で読み書きする

const OWNER = 'your-name@gmail.com'
const SMALL = 1_000
// 1つの文書にも、一度に送れる大きさにも収まらない
const LARGE = 9_000_000

const apps: FirebaseApp[] = []
let appCount = 0

const open = () => {
  const app = initializeApp(
    { apiKey: 'demo', projectId: 'demo-whiteboard' },
    `app-${(appCount += 1)}`
  )
  apps.push(app)
  const db = sdk.getFirestore(app)
  sdk.connectFirestoreEmulator(db, '127.0.0.1', 8080)
  return { app, db }
}

type SignIn = (auth: Auth, email: string) => Promise<UserCredential>

const viaGoogle: SignIn = (auth, email) => {
  const token = JSON.stringify({ sub: email, email, email_verified: true })
  return signInWithCredential(auth, GoogleAuthProvider.credential(token))
}
// 他人のアドレスでも名乗れる
const viaPassword: SignIn = (auth, email) => createUserWithEmailAndPassword(auth, email, 'password')

const signIn = async (email: string, start = viaGoogle) => {
  const { app, db } = open()
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const { user } = await start(auth, email)
  return { uid: user.uid, db, folder: createFirebaseFolder(user.uid, async () => ({ sdk, db })) }
}

// 縮まない文字列
const createText = (length: number): string => {
  const bytes = new Uint8Array(65_536)
  let text = ''
  while (text.length < length) text += Buffer.from(crypto.getRandomValues(bytes)).toString('base64')
  return `data:image/jpeg;base64,${text.slice(0, length)}`
}

const countParts = async ({ uid, db }: Awaited<ReturnType<typeof signIn>>) =>
  (await sdk.getDocs(sdk.collection(db, 'users', uid, 'parts'))).size

const PROJECT = 'projects/demo-whiteboard'

beforeAll(() => sdk.setLogLevel('silent'))
afterEach(async () => {
  const urls = [
    `http://127.0.0.1:8080/emulator/v1/${PROJECT}/databases/(default)/documents`,
    `http://127.0.0.1:9099/emulator/v1/${PROJECT}/accounts`,
  ]
  await Promise.all(urls.map((url) => fetch(url, { method: 'DELETE' })))
  await Promise.all(apps.splice(0).map(deleteApp))
})

describe('読み書き', () => {
  it.each([0, SMALL, LARGE])('%i 文字を、置いたとおりに読める', async (length) => {
    const { folder } = await signIn(OWNER)
    const text = `日本語 😀 ${createText(length)}`
    const tag = await folder.write('a.json', text)
    const item = await folder.open('a.json')
    expect(item?.tag).toBe(tag)
    expect((await item?.readText()) === text).toBe(true)
    expect(await folder.open('b.json')).toBeNull()
  })

  it('一覧には、名前と版と時刻だけが並ぶ', async () => {
    const { folder } = await signIn(OWNER)
    const before = Date.now()
    const tag = await folder.write('a.json', 'a')
    await folder.write('b.json', createText(LARGE))
    const items = await folder.list()
    expect(items.map(({ name }) => name)).toEqual(['a.json', 'b.json'])
    expect(items[0].tag).toBe(tag)
    expect(Math.abs(items[0].modifiedAt - before)).toBeLessThan(60_000)
  })

  it('書き直すか消すと、前の中身は残らない', async () => {
    const owner = await signIn(OWNER)
    const { folder } = owner
    await folder.write('a.json', createText(LARGE))
    expect(await countParts(owner)).toBeGreaterThan(6)
    const tag = await folder.write('a.json', 'a')
    expect(await countParts(owner)).toBe(1)
    await folder.remove('a.json', tag)
    expect(await countParts(owner)).toBe(0)
    expect(await folder.list()).toEqual([])
  })

  it('大きい中身を消す途中の見出しも、同じように消せる', async () => {
    const owner = await signIn(OWNER)
    const { folder, db, uid } = owner
    const tag = await folder.write('image-1.txt', createText(LARGE))
    // 消している途中で切れた形にする
    const files = sdk.collection(db, 'users', uid, 'files')
    const head = (await sdk.getDoc(sdk.doc(files, 'image-1.txt'))).data()
    await sdk.setDoc(sdk.doc(files, `page-${tag}.json`), head ?? {})
    await sdk.deleteDoc(sdk.doc(files, 'image-1.txt'))
    await folder.remove(`page-${tag}.json`, tag)
    expect(await countParts(owner)).toBe(0)
    expect(await folder.list()).toEqual([])
  })
})

describe('ほかの端末と重なったとき', () => {
  it('読んだときから変わっていれば、書かない・消さない', async () => {
    const { folder } = await signIn(OWNER)
    const first = await folder.write('board.json', '1', null)
    await expect(folder.write('board.json', 'x', null)).rejects.toMatchObject({ kind: 'changed' })
    const second = await folder.write('board.json', '2', first)
    await expect(folder.write('board.json', 'x', first)).rejects.toMatchObject({ kind: 'changed' })
    await expect(folder.remove('board.json', first)).rejects.toMatchObject({ kind: 'changed' })
    await expect(folder.remove('none', second)).rejects.toMatchObject({ kind: 'missing' })
    expect(await (await folder.open('board.json'))?.readText()).toBe('2')
  })

  it('同時に書いても、通るのは1つだけ', async () => {
    const { folder } = await signIn(OWNER)
    const tag = await folder.write('board.json', '0', null)
    const results = await Promise.allSettled(
      ['1', '2', '3'].map((text) => folder.write('board.json', text, tag))
    )
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
  })

  it('読んでいる間に消されたら、足りないものとする', async () => {
    const { folder } = await signIn(OWNER)
    const tag = await folder.write('a.json', 'a')
    const item = await folder.open('a.json')
    await folder.remove('a.json', tag)
    await expect(item?.readText()).rejects.toMatchObject({ kind: 'missing' })
  })
})

describe('使えるアカウント', () => {
  it('許可したアカウントなら、まだ何も無くても使える', async () => {
    const { folder } = await signIn(OWNER)
    await folder.prepare()
    expect(await folder.list()).toEqual([])
  })

  it('許可していないアカウントは、自分の分も使えない', async () => {
    const { folder } = await signIn('someone@example.com')
    await expect(folder.prepare()).rejects.toMatchObject({ kind: 'denied' })
    await expect(folder.write('a.json', 'a')).rejects.toMatchObject({ kind: 'denied' })
  })

  it('アドレスを確かめていないアカウントは使えない', async () => {
    const { folder } = await signIn(OWNER, viaPassword)
    await expect(folder.prepare()).rejects.toMatchObject({ kind: 'denied' })
  })

  it('許可したアカウントでも、ほかの人の分は使えない', async () => {
    const { db } = await signIn(OWNER)
    const folder = createFirebaseFolder('other', async () => ({ sdk, db }))
    await expect(folder.list()).rejects.toMatchObject({ kind: 'denied' })
  })

  it('サインインしていなければ使えない', async () => {
    const { uid } = await signIn(OWNER)
    const { db } = open()
    const folder = createFirebaseFolder(uid, async () => ({ sdk, db }))
    await expect(folder.open('board.json')).rejects.toMatchObject({ kind: 'denied' })
  })
})

describe('2台で使う', () => {
  it('写真のあるページが、もう1台に届き、両方の変更が合わさる', async () => {
    const mac = new Device((await signIn(OWNER)).folder)
    const phone = new Device((await signIn(OWNER)).folder)
    const photo = createText(LARGE)
    mac.write('ページ 1', 'はじめ', photo)
    await mac.sync()
    await phone.sync()
    expect(phone.page('ページ 1').canvasData === canvasOf('はじめ', photo)).toBe(true)

    mac.add('企画', 'mac')
    phone.write('ページ 1', 'iPhone で直した')
    await mac.sync()
    await phone.sync()
    await mac.sync()
    expect(mac.texts).toEqual([['iPhone で直した'], ['mac']])
    expect(phone.texts).toEqual(mac.texts)

    phone.remove('企画')
    await phone.sync()
    await mac.sync()
    expect(mac.names).toEqual(['ページ 1'])
  })
})
