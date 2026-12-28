/**
 * The start of a message as one line, for <title> and descriptions: runs of
 * whitespace (an OCR'd image is many short lines) become one space, and it is
 * cut by character, so an emoji isn't split in half.
 */
export function summarizeText(text: string | null | undefined, length: number) {
  return Array.from((text ?? '').replace(/\s+/g, ' ').trim())
    .slice(0, length)
    .join('')
}
