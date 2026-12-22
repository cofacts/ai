// The text tools of the reply editor (rumors-site's lib/editor.js): list prefixes
// in a plain-text reply. Each function answers with one edit — replace
// [start, end) with text — so the editor can apply it through the browser and
// Ctrl+Z still works.

export type ListStyle = 'BULLETED' | 'NUMBERED'

export type TextEdit = {
  start: number
  end: number
  text: string
  /** Where the cursor goes; after the new text when left out. */
  cursor?: number
}

const PREFIX = /^(\s*)([-*]|\d+\.)\s+/

function lineStartOf(value: string, cursor: number) {
  return value.lastIndexOf('\n', cursor - 1) + 1
}

function lineAt(value: string, cursor: number) {
  const start = lineStartOf(value, cursor)
  const newline = value.indexOf('\n', cursor)
  return {
    start,
    text: value.slice(start, newline === -1 ? undefined : newline),
  }
}

function numberOf(line: string) {
  const match = line.match(/^\s*(\d+)\.\s/)
  return match ? Number(match[1]) : 0
}

/** The list the cursor's line is in, for the pressed state of the buttons. */
export function listStyleAt(value: string, cursor: number): ListStyle | null {
  const marker = lineAt(value, cursor).text.match(PREFIX)?.[2]
  if (!marker) return null
  return marker === '-' || marker === '*' ? 'BULLETED' : 'NUMBERED'
}

/**
 * A list button: gives the cursor's line the prefix, swaps one style for the
 * other, or takes the prefix off when the line already has that style. A
 * numbered line goes on from the number of the line above.
 */
export function toggleList(
  value: string,
  cursor: number,
  style: ListStyle,
): TextEdit {
  const { start, text } = lineAt(value, cursor)
  const oldPrefix = text.match(PREFIX)?.[0] ?? ''
  const end = start + oldPrefix.length
  const previous = start === 0 ? '' : lineAt(value, start - 1).text
  let prefix = ''
  if (listStyleAt(value, cursor) !== style) {
    prefix = style === 'BULLETED' ? '- ' : `${numberOf(previous) + 1}. `
  }
  return {
    start,
    end,
    text: prefix,
    // Stays at the same place in the line's text.
    cursor: Math.max(cursor, end) + prefix.length - oldPrefix.length,
  }
}

/**
 * Whether a keydown belongs to an input method (注音, 倉頡, Japanese…), e.g. the
 * Enter that confirms a word. isComposing alone misses it in Safari: WebKit sends
 * compositionend before that keydown, so isComposing is already false and only
 * keyCode 229 tells (MDN, Element: keydown event).
 */
export function isInputMethodKey(event: {
  isComposing: boolean
  keyCode: number
}): boolean {
  return event.isComposing || event.keyCode === 229
}

/**
 * Enter inside a list: the new line gets the next prefix, and Enter on an item
 * with nothing in it ends the list. null outside a list: the browser's own Enter.
 */
export function continueList(value: string, cursor: number): TextEdit | null {
  const { start, text } = lineAt(value, cursor)
  const match = text.match(PREFIX)
  // Before or inside the prefix, Enter only pushes the item down.
  if (!match || cursor < start + match[0].length) return null
  if (text.trim() === match[0].trim()) {
    return { start, end: start + text.length, text: '' }
  }
  const [, indent, marker] = match
  const next =
    marker === '-' || marker === '*' ? marker : `${numberOf(text) + 1}.`
  return { start: cursor, end: cursor, text: `\n${indent}${next} ` }
}
