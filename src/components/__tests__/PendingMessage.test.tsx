// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PendingMessage } from '../PendingMessage'
import type { PendingItem } from '@/lib/runsApi'

afterEach(cleanup)

const item: PendingItem = {
  id: 'p1',
  parts: [
    { text: 'second question' },
    { text: '[SYSTEM] This message was sent at now.' },
  ],
  createdAt: 1,
}

describe('PendingMessage', () => {
  test('shows the text (not the date note) and its label', () => {
    render(<PendingMessage item={item} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('second question')).toBeTruthy()
    expect(screen.queryByText(/\[SYSTEM\]/)).toBeNull()
    expect(screen.getByText('等待送出')).toBeTruthy()
  })

  test('edit and delete buttons call back with the item', () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    render(<PendingMessage item={item} onEdit={onEdit} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button', { name: '編輯等待送出的訊息' }))
    expect(onEdit).toHaveBeenCalledWith(item)
    fireEvent.click(screen.getByRole('button', { name: '刪除等待送出的訊息' }))
    expect(onDelete).toHaveBeenCalledWith(item)
  })
})
