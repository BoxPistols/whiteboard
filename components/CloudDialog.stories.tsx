import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import type { CanvasStore } from '@/lib/store'
import type { CloudLink } from '@/lib/sync/cloudLink'
import CloudDialog from './CloudDialog'

const FOLDER_LINK: CloudLink = {
  id: 'link',
  account: { place: 'folder', id: 'account', name: 'ホワイトボード' },
  isActive: true,
}
const ONE_DRIVE_LINK: CloudLink = {
  ...FOLDER_LINK,
  account: { place: 'oneDrive', id: 'account', name: 'taro.yamada@example.com' },
}
const FIREBASE_LINK: CloudLink = {
  ...FOLDER_LINK,
  account: { place: 'firebase', id: 'account', name: 'taro.yamada@example.com' },
}
const SYNCED_AT = new Date(2026, 0, 1, 10, 30).getTime()

const withCloud = (state: Partial<CanvasStore>) =>
  withCanvasStore({
    showCloudDialog: true,
    cloudLink: FOLDER_LINK,
    cloudPlace: state.cloudLink?.account.place ?? 'folder',
    cloudProblem: null,
    cloudSyncedAt: SYNCED_AT,
    isCloudSyncing: false,
    isCloudConnecting: false,
    ...state,
  })

/** ほかの端末との同期を、始める・確かめる・やめる画面 */
const meta: Meta<typeof CloudDialog> = {
  title: 'Components/CloudDialog',
  component: CloudDialog,
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, height: '480px' } },
  },
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof CloudDialog>

/** まだつないでいないとき。フォルダを選べないブラウザでは、使えるブラウザを伝える */
export const Introduction: Story = { decorators: [withCloud({ cloudLink: null })] }

/** 同期しているとき */
export const Synced: Story = { decorators: [withCloud({})] }

export const Syncing: Story = { decorators: [withCloud({ isCloudSyncing: true })] }

/** ブラウザを開き直した後に、フォルダをまた使ってよいか確かめる */
export const Expired: Story = { decorators: [withCloud({ cloudProblem: 'expired' })] }

/** 選んだフォルダが、移されたり消されたりしているとき */
export const Gone: Story = { decorators: [withCloud({ cloudProblem: 'gone' })] }

/** ほかの端末のファイルが、まだ届いていないとき */
export const Partial: Story = { decorators: [withCloud({ cloudProblem: 'partial' })] }

/** サーバー（Firebase）につないでいるとき */
export const FirebaseSynced: Story = { decorators: [withCloud({ cloudLink: FIREBASE_LINK })] }

/** 許可していないアカウントを選んだとき */
export const FirebaseDenied: Story = {
  decorators: [withCloud({ cloudLink: FIREBASE_LINK, cloudProblem: 'denied' })],
}

/** OneDrive にサインインしているとき。約24時間ごとに、サインインし直してもらう */
export const OneDriveExpired: Story = {
  decorators: [withCloud({ cloudLink: ONE_DRIVE_LINK, cloudProblem: 'expired' })],
}
