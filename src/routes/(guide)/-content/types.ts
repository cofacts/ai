import type { MessageDescriptor } from '@lingui/core'

export type TutorialStepContent =
  | { type: 'text'; data: MessageDescriptor }
  | { type: 'image'; data: string }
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
