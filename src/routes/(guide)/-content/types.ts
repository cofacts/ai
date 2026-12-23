import type { MessageDescriptor } from '@lingui/core'
import type { Locale } from '@/lib/i18n/locale'

export type TutorialStepContent =
  | { type: 'text'; data: MessageDescriptor }
  | { type: 'image'; data: string }
  /** A screenshot of this app, one per language. */
  | { type: 'screenshot'; data: Record<Locale, string> }
  | { type: 'link'; data: string }

export type TutorialArticle = {
  title: MessageDescriptor
  subTitle: MessageDescriptor
  content?: MessageDescriptor
  subContent?: Array<{
    title: MessageDescriptor
    content?: Array<TutorialStepContent>
  }>
}
