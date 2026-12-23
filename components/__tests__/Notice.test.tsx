import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCanvasStore } from '@/lib/store'
import Notice from '../Notice'

const store = () => useCanvasStore.getState()
const show = (text: string, run?: () => void) =>
  act(() => store().showNotice(text, run && { label: '戻す', run }))
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const card = () => screen.getByRole('status').firstElementChild as HTMLElement

describe('Notice（操作の結果を伝える、数秒で消える知らせ）', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useCanvasStore.setState({ notice: null })
    render(<Notice />)
  })
  afterEach(() => vi.useRealTimers())

  it('5秒たつと消える', () => {
    show('隠しました')
    expect(screen.getByRole('status')).toHaveTextContent('隠しました')
    pass(4900)
    expect(screen.getByRole('status')).toHaveTextContent('隠しました')
    pass(200)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('続けて出したときは、後のものだけを、始めから数え直して出す', () => {
    show('隠しました')
    pass(4000)
    show('ロックしました')
    pass(4000)
    expect(screen.getByRole('status')).toHaveTextContent(/^ロックしました$/)
    pass(1100)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('ポインターを重ねている間は消さず、離れてから数え直す', () => {
    show('隠しました')
    fireEvent.pointerEnter(card())
    pass(20000)
    expect(screen.getByRole('status')).toHaveTextContent('隠しました')
    fireEvent.pointerLeave(card())
    pass(5100)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('重ねている間に次の知らせに替わっても、いつまでも残らない', () => {
    show('隠しました')
    fireEvent.pointerEnter(card())
    show('ロックしました')
    pass(5100)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('待っている間の知らせは、済むまで残る', () => {
    act(() => store().showNotice('読み込んでいます', undefined, true))
    pass(20000)
    expect(screen.getByRole('status')).toHaveTextContent('読み込んでいます')
    act(() => store().hideNotice())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('添えた操作を押すと、書きかけを終えてから1度だけ行い、知らせを消す', () => {
    const calls: string[] = []
    const commitEdits = vi.spyOn(store(), 'commitEdits').mockImplementation(() => {
      calls.push('commit')
    })
    show('隠しました', () => calls.push('run'))
    fireEvent.click(screen.getByRole('button', { name: '戻す' }))
    expect(calls).toEqual(['commit', 'run'])
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    commitEdits.mockRestore()
  })
})
