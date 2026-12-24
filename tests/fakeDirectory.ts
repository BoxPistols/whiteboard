// パソコンのフォルダ（File System Access API の handle）の代わり

const failure = (name: string) => new DOMException(name, name)

interface FakeFile {
  text: string
  lastModified: number
}

// 開き直しても同じフォルダを指す、フォルダの中身
interface FolderBody {
  name: string
  folders: Map<string, FolderBody>
  files: Map<string, FakeFile>
}

// 許可は、選んだフォルダと、その中のすべてに効く
interface Access {
  state: PermissionState
  // 確かめられたときの答え
  answer: PermissionState
  askCount: number
}

export class FakeDirectory {
  readonly kind = 'directory'
  // 次の書き込みで1回ずつ起こす例外
  writeErrors: string[] = []
  // 次に中身を読むときの例外
  readError: string | null = null

  private constructor(
    readonly body: FolderBody,
    readonly access: Access,
    private readonly clock: { now: number }
  ) {}

  static create(name: string, access: Partial<Access> = {}): FakeDirectory {
    return new FakeDirectory(
      { name, folders: new Map(), files: new Map() },
      { state: 'granted', answer: 'granted', askCount: 0, ...access },
      { now: 1000 }
    )
  }

  // 選択画面は、同じフォルダでも、選ぶたびに別の handle を返す
  pickAgain(): FakeDirectory {
    return new FakeDirectory(this.body, this.access, this.clock)
  }

  get handle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle
  }

  get name(): string {
    return this.body.name
  }

  // 「/」で区切った場所にあるファイル
  textAt(path: string): string | undefined {
    const names = path.split('/')
    const file = names.pop() ?? ''
    const folder = names.reduce<FolderBody | undefined>(
      (body, name) => body?.folders.get(name),
      this.body
    )
    return folder?.files.get(file)?.text
  }

  isSameEntry = async (other: unknown) => other instanceof FakeDirectory && other.body === this.body

  requestPermission = async (): Promise<PermissionState> => {
    this.access.askCount += 1
    if (this.access.state === 'prompt') this.access.state = this.access.answer
    return this.access.state
  }

  getDirectoryHandle = async (name: string, { create = false } = {}): Promise<FakeDirectory> => {
    this.check()
    const known = this.body.folders.get(name)
    if (!known && !create) throw failure('NotFoundError')
    const body = known ?? { name, folders: new Map(), files: new Map() }
    this.body.folders.set(name, body)
    return new FakeDirectory(body, this.access, this.clock)
  }

  getFileHandle = async (name: string, { create = false } = {}) => {
    this.check()
    const { files } = this.body
    if (!files.has(name)) {
      if (!create) throw failure('NotFoundError')
      files.set(name, { text: '', lastModified: this.clock.now })
    }
    return {
      getFile: async () => {
        const file = files.get(name)
        if (!file) throw failure('NotFoundError')
        return {
          size: file.text.length,
          lastModified: file.lastModified,
          text: async () => {
            if (this.readError) throw failure(this.readError)
            return file.text
          },
        }
      },
      createWritable: async () => {
        const error = this.writeErrors.shift()
        if (error) throw failure(error)
        let written = ''
        return {
          write: async (text: string) => {
            written = text
          },
          abort: async () => undefined,
          close: async () => {
            this.clock.now += 1000
            files.set(name, { text: written, lastModified: this.clock.now })
          },
        }
      },
    }
  }

  removeEntry = async (name: string) => {
    this.check()
    if (!this.body.files.delete(name)) throw failure('NotFoundError')
  }

  async *entries(): AsyncGenerator<[string, { kind: string }]> {
    this.check()
    for (const name of [...this.body.folders.keys()]) yield [name, { kind: 'directory' }]
    for (const name of [...this.body.files.keys()]) yield [name, { kind: 'file' }]
  }

  private check() {
    if (this.access.state !== 'granted') throw failure('NotAllowedError')
  }
}
