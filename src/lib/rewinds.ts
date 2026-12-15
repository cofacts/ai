/**
 * ADK's session rewind, applied to a list of stored events.
 *
 * Rewinding appends a marker event (`actions.rewindBeforeInvocationId`) and
 * deletes nothing; ADK drops the rewound events when it builds the model's
 * context. The screen must drop them the same way. This is a port of
 * `_apply_rewinds` (google/adk/events/_rewind_events.py), shared by the BFF
 * (to find the events an edit may target) and the browser.
 *
 * Walking from the newest event: a marker is dropped, and jumps back to the
 * first event of the invocation it names, skipping everything between (a
 * marker inside that span is skipped too, so a rewind of a rewind works).
 * Markers naming an unknown invocation, or one at or after the marker, rewind
 * nothing.
 */
interface RewindableEvent {
  invocationId?: string | null
  actions?: { rewindBeforeInvocationId?: string | null } | null
}

export function applyRewinds<TEvent extends RewindableEvent>(
  events: ReadonlyArray<TEvent>,
): Array<TEvent> {
  let firstIdx: Map<string, number> | null = null
  const kept: Array<TEvent> = []
  let i = events.length - 1
  while (i >= 0) {
    const event = events[i] as TEvent
    const target = event.actions?.rewindBeforeInvocationId
    if (target) {
      if (firstIdx === null) {
        firstIdx = new Map()
        events.forEach((e, idx) => {
          if (e.invocationId && !firstIdx!.has(e.invocationId)) {
            firstIdx!.set(e.invocationId, idx)
          }
        })
      }
      const rewindIdx = firstIdx.get(target)
      if (rewindIdx !== undefined && rewindIdx < i) i = rewindIdx
    } else {
      kept.push(event)
    }
    i--
  }
  return kept.reverse()
}
