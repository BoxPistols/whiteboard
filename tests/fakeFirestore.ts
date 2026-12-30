import type { FirebaseStore } from '@/lib/sync/firebaseClient'

// Firestore の代わり。使うものだけを、同じ名前で持つ

type Data = Record<string, unknown>

class FakeTimestamp {
  constructor(private readonly ms: number) {}
  toMillis = () => this.ms
}

class FakeBytes {
  constructor(private readonly bytes: Uint8Array) {}
  static fromUint8Array = (bytes: Uint8Array) => new FakeBytes(bytes)
  toUint8Array = () => this.bytes
}

interface Ref {
  path: string
}

export class FirebaseFailure extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

export class FakeFirestore {
  docs = new Map<string, Data>()
  // 一度に送った、書く・消すの数と、中身の大きさ
  sends: { count: number; size: number }[] = []
  // 書く前に割り込む
  onCommit: (() => void) | null = null
  // 書けたのに、返事だけが届かない回数
  lostReplies = 0
  // 次に読むときの失敗
  failure: Error | null = null
  private now = 1_000_000

  private snapshot = ({ path }: Ref) => ({
    id: path.split('/').at(-1),
    data: () => this.docs.get(path),
    get: (key: string) => this.docs.get(path)?.[key],
  })

  private read = async (ref: Ref) => {
    if (this.failure) throw this.failure
    return this.snapshot(ref)
  }

  private send = (writes: [Ref, Data | null][]) => {
    const sizes = writes.map(([, data]) =>
      data?.data instanceof FakeBytes ? data.data.toUint8Array().length : 0
    )
    this.sends.push({ count: writes.length, size: sizes.reduce((a, b) => a + b, 0) })
    this.now += 1000
    for (const [{ path }, data] of writes) {
      if (data) this.docs.set(path, { ...data, ...(data.modifiedAt ? this.stamp() : {}) })
      else this.docs.delete(path)
    }
  }

  private stamp = () => ({ modifiedAt: new FakeTimestamp(this.now) })

  private runTransaction = async (_db: unknown, task: (transaction: unknown) => Promise<void>) => {
    for (;;) {
      const writes: [Ref, Data | null][] = []
      await task({
        get: this.read,
        set: (ref: Ref, data: Data) => writes.push([ref, data]),
        delete: (ref: Ref) => writes.push([ref, null]),
      })
      this.onCommit?.()
      if (writes.length > 0) this.send(writes)
      if (this.lostReplies === 0) return
      this.lostReplies -= 1
    }
  }

  pathsIn = (collection: string) =>
    [...this.docs.keys()].filter((path) => path.split('/').at(-2) === collection)

  open = async (): Promise<FirebaseStore> => {
    const sdk = {
      Timestamp: FakeTimestamp,
      Bytes: FakeBytes,
      serverTimestamp: () => 'now',
      doc: (_db: unknown, ...names: string[]) => ({ path: names.join('/') }),
      collection: (_db: unknown, ...names: string[]) => ({ path: names.join('/') }),
      getDoc: this.read,
      getDocs: async ({ path }: Ref) => ({
        docs: this.pathsIn(path.split('/').at(-1) ?? '').map((p) => this.snapshot({ path: p })),
      }),
      setDoc: async (ref: Ref, data: Data) => this.send([[ref, data]]),
      runTransaction: this.runTransaction,
    }
    return { sdk, db: {} } as unknown as FirebaseStore
  }
}
