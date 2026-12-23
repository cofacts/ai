// Content ported from rumors-site components/Tutorial/content. Text and screenshots that show
// controls follow this app's UI.

import { msg } from '@lingui/core/macro'

import lineQrcode from '../-images/line-qrcode.webp'
import { screenshot } from './screenshot'
import type { TutorialArticle } from './types'

const articles: Array<TutorialArticle> = [
  {
    title: msg`Have you add Cofacts as your friend on LINE? Feel free to ask if you have any questions!`,
    subTitle: msg`Friend the chatbot and let it offer solutions to the suspicious messages, scams and fake news you received.`,
    content: msg`Scan QR code to add @cofacts to contact`,
    subContent: [
      {
        title: msg`Friend the Cofacts chatbot and report as much as you want!`,
        content: [
          {
            type: 'text',
            data: msg`This is the world's first chatbot capable of fact-checking and supports open source code. Send it any questionable messages you found. Add the bot as your friend and receive its welcoming messages. Cofacts wants to be your good friend!`,
          },
          {
            type: 'image',
            data: lineQrcode,
          },
        ],
      },
    ],
  },
  {
    title: msg`When receiving a suspicious message on your PC, search on the Cofacts website.`,
    subTitle: msg`You can paste it in the search box and always get relevant materials.`,
    content: msg`There is a magnifying glass in the upper right corner of the website. Paste the message you received or the keywords on your mind next to the magnifying glass to find information you care about!`,
    subContent: [
      {
        title: msg`Enhance accuracy of your checking progress with the filter`,
        content: [
          {
            type: 'text',
            data: msg`There is a filter in the lower right corner and a small monthly calendar on the left for time setting to help you target varied categories of contents, such as "recent", "within a specified time range", "most frequently asked", "latest response", and messages related to specific topics. You can choose whichever you want.`,
          },
          {
            type: 'screenshot',
            data: screenshot('check-rumors-tutorial-1'),
          },
        ],
      },
    ],
  },
  {
    title: msg`Vote, supplement, and show your curiosity`,
    subTitle: msg`You can help others troubled by fake news by supplementing checking materials, voting good to evaluate responses and showing your support for efforts in tackling misinformation.`,
    content: msg`There are many clues left by previous fact-checkers, or reporters who requested fact-checking) on the website. Vote up the clues you find helpful, such as image source, relevant fact-checking information, other useful reference, to applaud for the efforts! If you find information that may be helpful for fact-checking, click the report button to submit your findings.`,
    subContent: [
      {
        title: msg`Help train AI via classification`,
        content: [
          {
            type: 'text',
            data: msg`We need your help on the way developing our artificial intelligence. Click "Add Category" to have messages going through the first-round of classification processing. Also, you can take a look at the contents to see if you can check on the pieces of information.`,
          },
          {
            type: 'screenshot',
            data: screenshot('check-rumors-tutorial-2'),
          },
        ],
      },
    ],
  },
  {
    title: msg`Log in to the website or browse and check on LINE`,
    subTitle: msg`Log in to the Cofacts website. Welcome to join the largest fact-checking community! Let's contribute to civic technology.`,
    content: msg`Under the suspicious messages, find and select "Share" on the right to share the response to help your friends.\nChoose login in the upper right corner! Will you be the next Wow-rrior contributing a sky-high volume of up votes?`,
    subContent: [
      {
        title: msg`Cast your up votes whenever you pass by. Keep up on voting up!`,
        content: [
          {
            type: 'text',
            data: msg`After reading the response, if you regard it as a substantial content, please click like on the bottom left to vote up the response. In LINE, the bot will also inquire if a response is helpful. You can choose "Yes" to keep a good response helping more people! If you feel the response can be done better, please help fix it and respond with a new comment of yours.`,
          },
          {
            type: 'screenshot',
            data: screenshot('check-rumors-tutorial-3'),
          },
        ],
      },
    ],
  },
  {
    title: msg`Share the information you find!`,
    subTitle: msg`Now start to defeat rumors. The website of enriched information is waiting for you`,
    content: msg`Choose "(Hoax) for you". It is more blessed to give than to receive, and fact-checking is like standing on the shoulders of giants to look at the world. With your help, false information will be defeated one after another!`,
    subContent: [
      {
        title: msg`The first step is to select "Contains false information"`,
        content: [
          {
            type: 'text',
            data: msg`Provide the validated points you have checked on to communicate with the public on why the message contains false information, how readers can view and evaluate it from specific angles, and attach the source of information and reference you found to show your care and respect for fact-checking. Try to converse with sincerity and honesty when faced with questions from reporters and the public.`,
          },
        ],
      },
    ],
  },
]

export default articles
