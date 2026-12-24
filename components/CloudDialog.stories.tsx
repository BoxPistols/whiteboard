import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import type { CanvasStore } from '@/lib/store'
import CloudDialog from './CloudDialog'

const LINK = {
  id: 'link',
  account: { id: 'account', name: 'taro.yamada@example.com' },
  isActive: true,
}
const SYNCED_AT = new Date(2026, 0, 1, 10, 30).getTime()

const withCloud = (state: Partial<CanvasStore>) =>
  withCanvasStore({
    showCloudDialog: true,
    cloudLink: LINK,
    cloudProblem: null,
    cloudSyncedAt: SYNCED_AT,
    isCloudSyncing: false,
    isCloudSigningIn: false,
    ...state,
  })

/** 自分の OneDrive との同期を、始める・確かめる・やめる画面 */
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

/** まだつないでいないとき */
export const Introduction: Story = { decorators: [withCloud({ cloudLink: null })] }

/** 同期しているとき */
export const Synced: Story = { decorators: [withCloud({})] }

export const Syncing: Story = { decorators: [withCloud({ isCloudSyncing: true })] }

/** 約24時間ごとに、サインインし直してもらう */
export const Expired: Story = { decorators: [withCloud({ cloudProblem: 'expired' })] }

/** OneDrive の空きが足りないとき */
export const Full: Story = { decorators: [withCloud({ cloudProblem: 'full' })] }
