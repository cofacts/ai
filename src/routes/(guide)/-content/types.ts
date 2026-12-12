export type TutorialStepContent =
  | { type: 'text'; data: string }
  | { type: 'image'; data: string }
  | { type: 'link'; data: string }

export type TutorialArticle = {
  title: string
  subTitle: string
  content?: string
  subContent?: Array<{ title: string; content?: Array<TutorialStepContent> }>
}
