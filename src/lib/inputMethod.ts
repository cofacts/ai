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
