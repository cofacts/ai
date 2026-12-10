import { ReplyRequestItem } from './ReplyRequestItem'
import type { ReactNode } from 'react'

import type { ReplyRequestItemProps } from './ReplyRequestItem'

export type ReplyRequestEntry = ReplyRequestItemProps & { id: string }

/**
 * 網友回報補充 in 原始訊息 (Penpot MessagePage-1440 / MessagePage-原始訊息, block `Comment`):
 * the heading, the 補充 (Content/MessageListItem) and, under a dashed line, the form. The parent
 * picks which 補充 a visitor sees (`visibleReplyRequests`).
 */
export function ReplyRequests({
  replyRequests,
  form,
}: {
  replyRequests: ReadonlyArray<ReplyRequestEntry>
  /** ReplyRequestForm, with the page's data and writes. */
  form: ReactNode
}) {
  return (
    <section
      aria-labelledby="reply-requests-heading"
      className="flex flex-col gap-spacing-16"
    >
      <h3
        id="reply-requests-heading"
        className="border-b border-border-subtle pb-spacing-12 text-type-heading-xs text-text-primary"
      >
        網友回報補充
      </h3>
      {replyRequests.length === 0 ? (
        <p className="text-type-body-m text-text-secondary">還沒有網友補充。</p>
      ) : (
        <ul className="flex flex-col gap-spacing-24">
          {replyRequests.map(({ id, ...item }) => (
            <li key={id}>
              <ReplyRequestItem {...item} />
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-dashed border-border-control pt-spacing-16">
        {form}
      </div>
    </section>
  )
}
