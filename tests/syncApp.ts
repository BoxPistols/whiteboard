import { MemoryFolder, type Disk, type StoredFile } from './cloudDevices'

// OneDrive などの同期アプリの代わり。ファイルごとに、遅れたり、順番が入れ替わったりして届く

type FolderName = keyof Disk

interface Known {
  // 前に合わせたときの、パソコンとクラウドの版
  local: string | undefined
  cloud: string | undefined
}

const FOLDER_NAMES: FolderName[] = ['lists', 'files']

export class SyncApp {
  private cloud = new Map<string, StoredFile>()
  private disks = new Map<Disk, Map<string, Known>>()
  private count = 0
  // どちらも書き換えていて、合わせられなかったファイル。端末ごとに別のファイルに書いていれば起きない
  clashes: string[] = []

  addDisk(): Disk {
    const disk = { lists: new MemoryFolder(), files: new MemoryFolder() }
    this.disks.set(disk, new Map())
    return disk
  }

  // まだ受け渡していないファイル
  pending(disk: Disk): string[] {
    const known = this.disks.get(disk)!
    const local = FOLDER_NAMES.flatMap((folder) =>
      [...disk[folder].files.keys()].map((name) => `${folder}/${name}`)
    )
    return [...new Set([...local, ...this.cloud.keys(), ...known.keys()])].filter((path) => {
      const { local: before, cloud } = known.get(path) ?? {}
      return this.fileOf(disk, path)?.tag !== before || this.cloud.get(path)?.tag !== cloud
    })
  }

  // 1つのファイルを受け渡す
  transfer(disk: Disk, path: string): void {
    const known = this.disks.get(disk)!
    const before = known.get(path)
    const local = this.fileOf(disk, path)
    const cloud = this.cloud.get(path)
    const isLocalChanged = local?.tag !== before?.local
    const isCloudChanged = cloud?.tag !== before?.cloud
    if (isLocalChanged && isCloudChanged && local && cloud && local.text !== cloud.text) {
      this.clashes.push(path)
    }
    // 片方で消し、片方で変えていれば、変えた方を残す
    const isUpload = isLocalChanged && (!isCloudChanged || !!local)
    const source = isUpload ? local : cloud
    this.count += 1
    const copy = source && { ...source, tag: `app-${this.count}` }
    if (isUpload) this.put(this.cloud, path, copy)
    else this.put(disk[this.split(path)[0]].files, this.split(path)[1], copy)
    known.set(path, {
      local: this.fileOf(disk, path)?.tag,
      cloud: this.cloud.get(path)?.tag,
    })
  }

  transferAll(...disks: Disk[]): void {
    const targets = disks.length > 0 ? disks : [...this.disks.keys()]
    for (let isBusy = true; isBusy; ) {
      isBusy = false
      for (const disk of targets) {
        for (const path of this.pending(disk)) {
          this.transfer(disk, path)
          isBusy = true
        }
      }
    }
  }

  private put(files: Map<string, StoredFile>, name: string, file: StoredFile | undefined): void {
    if (file) files.set(name, file)
    else files.delete(name)
  }

  private split(path: string): [FolderName, string] {
    const [folder, name] = path.split('/')
    return [folder as FolderName, name]
  }

  private fileOf(disk: Disk, path: string): StoredFile | undefined {
    const [folder, name] = this.split(path)
    return disk[folder].files.get(name)
  }
}
