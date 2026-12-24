import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import type { CloudProblem } from '@/lib/sync/cloudError'
import CloudIndicator from './CloudIndicator'

const withProblem = (cloudProblem: CloudProblem) =>
  withCanvasStore({
    cloudLink: { id: 'link', account: { id: 'account', name: '' }, isActive: true },
    cloudProblem,
    showCloudDialog: false,
    isCloudSigningIn: false,
  })

/** 同期が止まっている印。ボードの上の中央に出す */
const meta: Meta<typeof CloudIndicator> = {
  title: 'Components/CloudIndicator',
  component: CloudIndicator,
  parameters: { layout: 'centered', docs: { story: { inline: false, height: '120px' } } },
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof CloudIndicator>

/** 押すと、そのままサインインの画面へ移る */
export const Expired: Story = { decorators: [withProblem('expired')] }

/** 押すと、理由とできることを出す */
export const Newer: Story = { decorators: [withProblem('newer')] }
