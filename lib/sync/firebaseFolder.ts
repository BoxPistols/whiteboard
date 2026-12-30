import type { DocumentReference, DocumentSnapshot } from 'firebase/firestore/lite'
import { BOARD_FILE } from './cloudBoard'
import { CloudError } from './cloudError'
import type { CloudFolder } from './cloudTypes'
import { forEachParallel } from './contentFiles'
import type { OpenFirebaseStore } from './firebaseAccount'
import { runFirebase, type FirebaseStore } from './firebaseClient'
import { compressText, expandText } from './gzip'

// Firestore を、ファイルを置くフォルダとして使う。
// users/<uid>/files/<名前> に見出しを、users/<uid>/parts/<tag>-<番号> に中身を分けて置く。
// 見出しは小さいままなので、変わったかを確かめるだけなら、中身を受け取らずに済む

const USERS = 'users'
const FILES = 'files'
const PARTS = 'parts'
// 1つの文書は 1MiB まで。ほかの上限も、https://firebase.google.com/docs/firestore/quotas にある
const PART_SIZE = 900_000
// 一度に送れるのは 10MiB まで。送るときに約3割増える分を見込む
const MAX_PARTS_AT_ONCE = 6
// 応えないまま待ち続けないための上限。中身の受け渡しは、遅い回線でも終わるように長くする
const REQUEST_TIMEOUT_MS = 30_000
const CONTENT_TIMEOUT_MS = 300_000

interface FileHead {
  // 書くたびに変わる。中身を置いた場所の名前も兼ねる
  tag: string
  // 中身をいくつに分けたか
  count: number
  modifiedAt: number
}

const withTimeout = async <T>(task: Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CloudError('offline')), timeoutMs)
  })
  try {
    return await Promise.race([task, timeout])
  } finally {
    clearTimeout(timer)
  }
}

const splitBytes = (bytes: Uint8Array): Uint8Array[] =>
  Array.from({ length: Math.ceil(bytes.length / PART_SIZE) }, (_, i) =>
    bytes.subarray(i * PART_SIZE, (i + 1) * PART_SIZE)
  )

const joinBytes = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const joined = new Uint8Array(parts.reduce((total, { length }) => total + length, 0))
  let offset = 0
  for (const part of parts) {
    joined.set(part, offset)
    offset += part.length
  }
  return joined
}

export const createFirebaseFolder = (uid: string, openStore: OpenFirebaseStore): CloudFolder => {
  const run = <T>(task: (store: FirebaseStore) => Promise<T>, timeoutMs = REQUEST_TIMEOUT_MS) =>
    runFirebase(() => withTimeout(openStore().then(task), timeoutMs))

  const fileRef = ({ sdk, db }: FirebaseStore, name: string) => sdk.doc(db, USERS, uid, FILES, name)
  const partRef = ({ sdk, db }: FirebaseStore, tag: string, index: number) =>
    sdk.doc(db, USERS, uid, PARTS, `${tag}-${index}`)
  const partRefs = (store: FirebaseStore, { tag, count }: Pick<FileHead, 'tag' | 'count'>) =>
    Array.from({ length: count }, (_, i) => partRef(store, tag, i))

  const readHead = ({ sdk }: FirebaseStore, snapshot: DocumentSnapshot): FileHead | null => {
    const data = snapshot.data()
    if (!data) return null
    const { tag, count, modifiedAt } = data
    const isValid =
      typeof tag === 'string' && typeof count === 'number' && modifiedAt instanceof sdk.Timestamp
    if (!isValid) throw new CloudError('failed')
    return { tag, count, modifiedAt: modifiedAt.toMillis() }
  }

  const readPart = async ({ sdk }: FirebaseStore, ref: DocumentReference): Promise<Uint8Array> => {
    const bytes: unknown = (await sdk.getDoc(ref)).get('data')
    // 見出しを読んだ後に、書き換えられたか、片付けられた
    if (!(bytes instanceof sdk.Bytes)) throw new CloudError('missing')
    return bytes.toUint8Array()
  }

  const readText = (head: FileHead): Promise<string> =>
    run(async (store) => {
      const parts: Uint8Array[] = []
      await forEachParallel([...partRefs(store, head).entries()], async ([i, ref]) => {
        parts[i] = await readPart(store, ref)
      })
      return expandText(joinBytes(parts))
    }, CONTENT_TIMEOUT_MS)

  return {
    // 置き場所は、書いたときにできる。使えるアカウントかだけを確かめる
    prepare: () =>
      run(async (store) => {
        await store.sdk.getDoc(fileRef(store, BOARD_FILE))
      }),
    open: (name) =>
      run(async (store) => {
        const head = readHead(store, await store.sdk.getDoc(fileRef(store, name)))
        return head && { tag: head.tag, readText: () => readText(head) }
      }),
    write: (name, text, tag, beforeSend) =>
      run(async (store) => {
        const { sdk, db } = store
        const parts = splitBytes(await compressText(text))
        const next = { tag: crypto.randomUUID(), count: parts.length }
        const refs = partRefs(store, next)
        const dataOf = (index: number) => ({ data: sdk.Bytes.fromUint8Array(parts[index]) })
        const head = { ...next, modifiedAt: sdk.serverTimestamp() }
        // 一度に送れない大きさなら、中身を先に置く。途中で切れても残り続けないよう、
        // 使っていない写真として見出しを付けておき、ほかのファイルと同じく片付ける（cleanUp.ts）
        const draft =
          parts.length > MAX_PARTS_AT_ONCE ? fileRef(store, `image-${next.tag}.txt`) : null
        if (draft) {
          await sdk.setDoc(draft, head)
          await forEachParallel([...refs.entries()], ([i, ref]) => sdk.setDoc(ref, dataOf(i)))
        }
        // 見出しと中身は、まとめて入れ替わる。間にほかの端末が書いていれば、初めからやり直す
        await sdk.runTransaction(db, async (transaction) => {
          const ref = fileRef(store, name)
          const current = readHead(store, await transaction.get(ref))
          // 書けていたのに、返事だけが届かなかった。続けると、置いた中身を前の中身として消してしまう
          if (current?.tag === next.tag) return
          if (tag !== undefined && (current?.tag ?? null) !== tag) throw new CloudError('changed')
          beforeSend?.()
          transaction.set(ref, head)
          if (draft) transaction.delete(draft)
          else refs.forEach((part, i) => transaction.set(part, dataOf(i)))
          if (current) partRefs(store, current).forEach((part) => transaction.delete(part))
        })
        return next.tag
      }, CONTENT_TIMEOUT_MS),
    list: () =>
      run(async (store) => {
        const { sdk, db } = store
        const { docs } = await sdk.getDocs(sdk.collection(db, USERS, uid, FILES))
        return docs.flatMap((snapshot) => {
          const head = readHead(store, snapshot)
          return head ? { name: snapshot.id, tag: head.tag, modifiedAt: head.modifiedAt } : []
        })
      }),
    remove: (name, tag) =>
      run(async (store) => {
        const ref = fileRef(store, name)
        await store.sdk.runTransaction(store.db, async (transaction) => {
          const current = readHead(store, await transaction.get(ref))
          if (!current) throw new CloudError('missing')
          if (current.tag !== tag) throw new CloudError('changed')
          transaction.delete(ref)
          partRefs(store, current).forEach((part) => transaction.delete(part))
        })
      }),
  }
}
