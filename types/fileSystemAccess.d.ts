// File System Access API のうち、TypeScript の標準の型にまだ無いもの。
// Chrome と Edge だけにあるため、使う前に、あるかどうかを確かめる（lib/sync/pickedFolder.ts）

interface FileSystemPermissionDescriptor {
  mode?: 'read' | 'readwrite'
}

interface FileSystemHandle {
  queryPermission?: (descriptor?: FileSystemPermissionDescriptor) => Promise<PermissionState>
  requestPermission?: (descriptor?: FileSystemPermissionDescriptor) => Promise<PermissionState>
}

interface DirectoryPickerOptions {
  // 前に選んだ場所を、用途ごとに覚える名前
  id?: string
  mode?: 'read' | 'readwrite'
}

interface Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>
}
