import { useCanvasStore } from '../store'

// 画面を覆う表示が出ているか。その間は、背後のボードをキー操作で変えない
export const isModalOpen = (): boolean => {
  const { showShortcutsModal, showTokenManager, showCloudDialog, showImageDialog } =
    useCanvasStore.getState()
  return showShortcutsModal || showTokenManager || showCloudDialog || showImageDialog
}
