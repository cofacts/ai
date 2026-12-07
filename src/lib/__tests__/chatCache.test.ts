import { describe, expect, test } from 'vitest'
import {
  INITIAL_CHAT_STATE,
  applyEventToState,
  dateNotePart,
} from '../chatCache'
import type { AdkEvent } from '../adk'

/**
 * draft_factcheck_response is re-callable (cofacts/ai#117): the writer may
 * submit several proposals per turn, and only a SUCCESSFUL one should ever
 * become `lastReplyDraftId` (the one the drawer auto-pops when the turn
 * ends) -- a gate-rejected proposal (missing sources, unconfirmed claims,
 * etc.) must not overwrite a prior good draft.
 */

function draftCallEvent(id: string, text: string): AdkEvent {
  return {
    author: 'writer',
    content: {
      role: 'model',
      parts: [
        {
          functionCall: {
            id,
            name: 'draft_factcheck_response',
            args: { text, classification: 'RUMOR', references: 'https://x' },
          },
        },
      ],
    },
  } as unknown as AdkEvent
}

function draftResponseEvent(id: string, success: boolean): AdkEvent {
  return {
    author: 'writer',
    content: {
      role: 'user',
      parts: [
        {
          functionResponse: {
            id,
            name: 'draft_factcheck_response',
            response: { success, text: success ? 'ok' : 'rejected: fix x' },
          },
        },
      ],
    },
  } as unknown as AdkEvent
}

describe('applyEventToState / lastReplyDraftId', () => {
  test('a function_call alone does not set lastReplyDraftId', () => {
    const state = applyEventToState(
      INITIAL_CHAT_STATE,
      draftCallEvent('fc-1', 'draft v1'),
    )
    expect(state.lastReplyDraftId).toBeNull()
  })

  test('a successful function_response sets lastReplyDraftId', () => {
    let state = applyEventToState(
      INITIAL_CHAT_STATE,
      draftCallEvent('fc-1', 'draft v1'),
    )
    state = applyEventToState(state, draftResponseEvent('fc-1', true))
    expect(state.lastReplyDraftId).toBe('fc-1')
  })

  test('a rejected (gate-failed) function_response does NOT set lastReplyDraftId', () => {
    let state = applyEventToState(
      INITIAL_CHAT_STATE,
      draftCallEvent('fc-1', 'draft v1'),
    )
    state = applyEventToState(state, draftResponseEvent('fc-1', false))
    expect(state.lastReplyDraftId).toBeNull()
  })

  test('a rejected proposal after a prior success does not clobber the prior successful draft id', () => {
    let state = applyEventToState(
      INITIAL_CHAT_STATE,
      draftCallEvent('fc-1', 'draft v1'),
    )
    state = applyEventToState(state, draftResponseEvent('fc-1', true))
    state = applyEventToState(state, draftCallEvent('fc-2', 'draft v2 (bad)'))
    state = applyEventToState(state, draftResponseEvent('fc-2', false))
    expect(state.lastReplyDraftId).toBe('fc-1')
  })

  test('a second successful proposal updates lastReplyDraftId to the newer call', () => {
    let state = applyEventToState(
      INITIAL_CHAT_STATE,
      draftCallEvent('fc-1', 'draft v1'),
    )
    state = applyEventToState(state, draftResponseEvent('fc-1', true))
    state = applyEventToState(state, draftCallEvent('fc-2', 'draft v2'))
    state = applyEventToState(state, draftResponseEvent('fc-2', true))
    expect(state.lastReplyDraftId).toBe('fc-2')
  })

  test('function_response for an unrelated tool never sets lastReplyDraftId', () => {
    let state = applyEventToState(INITIAL_CHAT_STATE, {
      author: 'writer',
      content: {
        role: 'model',
        parts: [
          {
            functionCall: {
              id: 'fc-9',
              name: 'search_cofacts_database',
              args: {},
            },
          },
        ],
      },
    } as unknown as AdkEvent)
    state = applyEventToState(state, {
      author: 'writer',
      content: {
        role: 'user',
        parts: [
          {
            functionResponse: {
              id: 'fc-9',
              name: 'search_cofacts_database',
              response: { success: true },
            },
          },
        ],
      },
    } as unknown as AdkEvent)
    expect(state.lastReplyDraftId).toBeNull()
  })
})

/**
 * sendChatMessage adds a date part to each message so the writer knows today's
 * date (cofacts/ai#217). It reaches ADK but must never be shown in the chat.
 */
describe('dateNotePart', () => {
  test("is the user's local date, with no time of day", () => {
    // Built from local fields, so it is 12-08 in whatever zone the test runs.
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    expect(dateNotePart(new Date(2026, 11, 8, 0, 30))).toEqual({
      text: `[SYSTEM] This message was sent on 2026-12-08 (${timeZone}).`,
    })
    expect(dateNotePart(new Date(2026, 11, 8, 23, 59))).toEqual(
      dateNotePart(new Date(2026, 11, 8, 0, 0)),
    )
  })

  test('is hidden when the message comes back from session history', () => {
    const state = applyEventToState(INITIAL_CHAT_STATE, {
      author: 'user',
      content: {
        role: 'user',
        parts: [{ text: '這是真的嗎？' }, dateNotePart()],
      },
    } as unknown as AdkEvent)

    expect(state.messages).toHaveLength(1)
    expect(state.messages[0]?.parts).toEqual([{ text: '這是真的嗎？' }])
  })

  test('keeps a user message that merely looks like a date note', () => {
    const state = applyEventToState(INITIAL_CHAT_STATE, {
      author: 'user',
      content: {
        role: 'user',
        parts: [
          {
            text: '[SYSTEM] This message was sent on 2026-12-08. 這是真的嗎？',
          },
        ],
      },
    } as unknown as AdkEvent)

    expect(state.messages).toHaveLength(1)
  })
})
