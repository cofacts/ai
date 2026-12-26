import { msg } from '@lingui/core/macro'

// Content ported from rumors-site pages/impact.js and components/ReportPage, unchanged. Messages
// keep rumors-site's msgids (line breaks folded into spaces), so its zh-TW translations carry over.

import communityImg from './-images/ecosystem-community.webp'
import devsImg from './-images/ecosystem-devs.webp'
import intlImg from './-images/ecosystem-intl.webp'
import researchImg from './-images/ecosystem-research.webp'
import feature1Img from './-images/feature-1.webp'
import feature2Img from './-images/feature-2.webp'
import feature3Img from './-images/feature-3.webp'
import feature4Img from './-images/feature-4.webp'
import aiImg from './-images/feature-ai.webp'
import featureCommunityImg from './-images/feature-community.webp'
import factCheckImg from './-images/feature-fact-check.webp'
import feedbackImg from './-images/feature-feedback.webp'
import lineImg from './-images/feature-line.webp'
import newUiImg from './-images/feature-new-ui.webp'
import rssImg from './-images/feature-rss.webp'
import searchImg from './-images/feature-search.webp'
import statsImg from './-images/feature-stats.webp'
import tutorialImg from './-images/feature-tutorial.webp'
import type { MessageDescriptor } from '@lingui/core'

/** Text rumors-site shows in zh-TW on every host; it has no English source to translate from. */
type ZhOnly = string
type Text = MessageDescriptor | ZhOnly

/** A picture with its intrinsic size, which holds its place while it loads. */
export type Picture = { src: string; width: number; height: number }

export const ECOSYSTEM: Array<{
  title: MessageDescriptor
  image: Picture
  body: MessageDescriptor
  links: Array<{ href: string; label: MessageDescriptor }>
}> = [
  {
    title: msg`Fact-check community`,
    image: { src: communityImg, width: 694, height: 610 },
    body: msg`Involves in physical gatherings, independent contributions, daily audit reports as the frontline organizational community.`,
    links: [
      {
        href: 'https://www.youtube.com/watch?v=LkwOLicel4A',
        label: msg`Meet Cofacts editors: the need to keep fighting disinformation`,
      },
      {
        href: 'https://www.facebook.com/groups/cofacts/',
        label: msg`Facebook group for Cofacts editors`,
      },
      { href: 'https://cofacts.kktix.cc/', label: msg`Past editor's meetups` },
      {
        href: 'https://docs.google.com/presentation/d/1QCAPtwkxreQ4EUtIWsOgR4c8h4tkRs22Qvv7jBFNrfI/',
        label: msg`Editor meetups' opening slides`,
      },
    ],
  },
  {
    title: msg`Developers`,
    image: { src: devsImg, width: 694, height: 610 },
    body: msg`Establish the fact-checking platform, develop chatbots, and create technological tools to solve problems.`,
    links: [
      {
        href: 'https://hackmd.io/@mrorz/r1nfwTrgM',
        label: msg`Cofacts developer entry page and system diagram`,
      },
      {
        href: 'https://g0v.hackmd.io/@mrorz/SJ1f6uU5X',
        label: msg`How to run Cofacts on your laptop workshop @ g0v summit 2018`,
      },
    ],
  },
  {
    title: msg`International sharing`,
    image: { src: intlImg, width: 694, height: 610 },
    body: msg`Provides teaching resources of development, focuses on open source sharing, assists in the development of chatbots, interacts with international communities and helps with technical support.`,
    links: [
      {
        href: 'https://www.youtube.com/watch?v=569cj67xN7c',
        label: msg`Introduction to Cofacts @ Google News Lab APAC summit 2017`,
      },
      {
        href: 'https://www.youtube.com/watch?v=9iS_Fy2iWb0',
        label: msg`Cofacts Design @ Chulalongkorn University, 2019`,
      },
      {
        href: 'https://www.youtube.com/watch?v=DgcI0N2HTMA',
        label: msg`Cofacts Design @ LINE DEVELOPER DAY 2020`,
      },
      {
        href: 'https://g0v.hackmd.io/@mrorz/SJ1f6uU5X',
        label: msg`How to run Cofacts on your laptop workshop @ g0v summit 2018`,
      },
      {
        href: 'https://cofact.org',
        label: msg`Cofacts clone - Cofact by OpenDream, Thailand`,
      },
    ],
  },
  {
    title: msg`Research`,
    image: { src: researchImg, width: 694, height: 610 },
    body: msg`Provides open data for investigative journalists and scholars to conduct research and analysis, and keep data analysis materials public.`,
    links: [
      { href: 'https://github.com/cofacts', label: msg`Cofacts open dataset` },
      {
        href: 'https://cofacts.tw/analytics',
        label: msg`Cofacts usage analytics`,
      },
      { href: 'https://api.cofacts.tw', label: msg`Cofacts API` },
    ],
  },
]

/** The ecosystem figures, in zh-TW on every host as on rumors-site. */
export const STATS: Array<{
  name: ZhOnly
  value: string
  unit?: ZhOnly
  valueFirst?: boolean
}> = [
  { name: '資料收錄', value: '45,600' },
  { name: '完成查核數', value: '45,000' },
  { name: '上線編輯', value: '10', unit: ' 名 / 週' },
  { name: '新增回應', value: '15,000', unit: ' 篇 / 年' },
  { name: '志工實體聚會', value: '每 2 個月', valueFirst: true },
  { name: '網站 PV', value: '10,000,000', unit: ' 次 / 年' },
  { name: '機器人自動回應', value: '200,000', unit: ' 次 / 年' },
]

export const EMPOWER: Array<ZhOnly> = [
  '即便是擁有思辨能力、查證能力的個體，遇到 LINE 上來自不同聊天視窗、的不實訊息，也會覺得重複查找資料回應很吃力、甚至放棄掙扎。',
  'Cofacts 像是這些人面對假訊息時，共同編纂的一份共筆；Cofacts 聊天機器人會查詢現有不實訊息的澄清回應、也能讓人提交新的申訴，把需要查證的資訊送進公開資料庫。',
  '此類資源的共享，讓散佈在各個聊天群組、關心不實訊息影響的公民們，開始有了團結起來抵抗不實訊息的基礎；Cofacts 也會舉辦查核工作坊，培訓進行新的編輯志工培力，讓大家能齊聚一堂，不用再孤軍奮戰。',
]

export const TOWER: Array<ZhOnly> = [
  'Cofacts 蒐集到的訊息、編輯志工撰寫的回應、以及訊息熱門程度等統計資料，不只與 Cofacts 的使用者共享，也以開放資料的形式，回饋給社會。',
  '有如香檳塔一般，Cofacts 從社會各方匯聚、承接群眾協作的回報與闢謠，再以 CC 授權散佈，讓第三方的查詢聊天機器人（如趨勢科技防詐達人、Gogolook 美玉姨）、調查記者（如報導者、Readr）與研究單位能加以運用，服務更廣大的受眾，也創造更多可能。',
  '截至 2021，Cofacts 是唯一一個同時結合聊天機器人、公開回報且開放回應之開放原始碼系統。任何有志之士均能使用 Cofacts 的程式碼，架設自己的開放闢謠系統且自行經營社群。',
]

export const FEATURES: Array<{
  image: Picture
  title: Text
  content: MessageDescriptor
  mobileReverse?: boolean
}> = [
  {
    image: { src: feature1Img, width: 210, height: 300 },
    title: msg`Notification`,
    content: msg`An exclusive service keeps users from repeating requests and provides immediate information about false messages in the previous queries.`,
  },
  {
    image: { src: feature2Img, width: 196, height: 300 },
    title: msg`Personal fact-check contribution`,
    content: msg`Volunteers would login Cofacts and fact-check the suspicious messages. What fact-checkers have replied and commented would be transparent and reviewed, the achievement was opened and shareable.`,
    mobileReverse: true,
  },
  {
    image: { src: feature3Img, width: 301, height: 300 },
    title: msg`AI tagging`,
    content: msg`Cofacts has categorized misinformation via topics automatically, making different expertise focus on their professional fields. Such as COVID-19, Vaccine related, propaganda, public policy, or fraud, these could be categorized by Artificial Intelligence.`,
  },
  {
    image: { src: feature4Img, width: 300, height: 300 },
    title: '工程典範',
    content: msg`Cofacts has provided API connecting instruction, fact-checking system since 2016. This achievement leads the combating misinformation ecosystem. There were third party chatbots connecting to Cofacts open API and IFCN member started to conduct own chatbots.`,
    mobileReverse: true,
  },
]

export const ORIGINAL_FEATURES: Array<{
  image: Picture
  title: MessageDescriptor
  content: MessageDescriptor
}> = [
  {
    image: { src: rssImg, width: 250, height: 250 },
    title: msg`RSS Reading ability`,
    content: msg`Our database has a large quantity of material, so we use a subscription system to help link up to IFTTT, find popular topics, and to link to LINE, telegram, Slack and mail to send reminders that verification is underway.`,
  },
  {
    image: { src: lineImg, width: 250, height: 250 },
    title: msg`LINE notifications`,
    content: msg`Traditional chatbots can only report information that has already been verified, but now when one tries to check a non-yet verified piece of information, the system can send a notification when the information has been verified. If a better response has since been provided, the system can also send a notification to ensure that information provided is always the most up-to-date.`,
  },
  {
    image: { src: searchImg, width: 250, height: 250 },
    title: msg`Users can easily check infromation that has already been asked about`,
    content: msg`You can access the list of rumours that have already been checked, and the chatbot can help you organise your own table of information and help produce personalised information`,
  },
  {
    image: { src: newUiImg, width: 250, height: 250 },
    title: msg`The UI of the new website`,
    content: msg`The site now has gamified features and it is nohow easier to see the contribution of each collaborator. We also now have data visualisation and the tools to see what material has been accessed by journalists and the process of verification for each article.`,
  },
  {
    image: { src: aiImg, width: 250, height: 250 },
    title: msg`AI automatic categorisation`,
    content: msg`We use machine learning technology to help categorise our data. The technology is capable of correctly labeling messages as being about politics, scams, the environment, energy, amongst others. This helps doctors or journalists quickly find messages relating to their areas of expertise to help with message verification.`,
  },
  {
    image: { src: featureCommunityImg, width: 250, height: 250 },
    title: msg`Community Builder`,
    content: msg`We help community organisers to efficiently check up on current work progress, the quantity of messages, the positive reviews under the review mechanism, the list of contributors who helped with the output, and the review of response and user feedback from a particular period.`,
  },
  {
    image: { src: factCheckImg, width: 250, height: 250 },
    title: msg`The ecology of fact checking`,
    content: msg`We collaborate with all fact checking organizations and help them enter the fact checking community by setting aside their competition and rivalry, and encourage them to work together to help create the largest datasets possible.`,
  },
  {
    image: { src: tutorialImg, width: 250, height: 250 },
    title: msg`Teaching tools`,
    content: msg`Cofacts helps educators the ability to create their own chatbots with search capabilities. We provide free consultancy and assistance to our international collaborators to help the open source community grow. Thailand has already successfully replicated Cofacts' experience to create their own search chatbot based on Cofacts.`,
  },
  {
    image: { src: feedbackImg, width: 250, height: 250 },
    title: msg`User Feedback`,
    content: msg`We collected user feedback and encourage users to cooperate with us to create a better open source environment in which many can use our resources. In addition, by encouraging user feedback and collaboration, our collaborators can use this feedback to help improve their user experience.`,
  },
  {
    image: { src: statsImg, width: 250, height: 250 },
    title: msg`Data`,
    content: msg`Cofacts provides a chart that explains how to link the chatbot to a website as a way to help researchers and journalists to follow important topics and write impactful reports. There have already been many academics from Taiwan and other countries who have quoted this data, and many have directly accessed material Cofacts' open database.`,
  },
]
