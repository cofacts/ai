// The license notice of Cofacts content, worded as rumors-site's lib/terms.js
// (zh_TW). Replies and messages are CC BY-SA 4.0; whoever reuses them must
// credit the community and link to each item.

export const TERMS_AUTHOR = '「Cofacts 真的假的」訊息回報機器人與查證協作社群'
export const TERMS_AUTHOR_URL =
  'https://www.facebook.com/groups/cofacts/permalink/1959641497601003/'
export const TERMS_LICENSE = 'CC授權 姓名標示-相同方式分享 4.0'
export const TERMS_SHORT_LICENSE = 'CC BY-SA 4.0'
export const TERMS_LICENSE_URL =
  'https://creativecommons.org/licenses/by-sa/4.0/'
export const COFACTS_LINE_URL = 'https://line.me/R/ti/p/%40cofacts'

/**
 * The notice as plain text, for what leaves the page (a shared reply, copied
 * text): 「{subject}取自…，採 CC BY-SA 4.0 授權提供。…」.
 */
export function termsText(subject: string) {
  return `${subject}取自${TERMS_AUTHOR}，採 ${TERMS_SHORT_LICENSE} 授權提供。若欲補充資訊請訪問 Cofacts LINE bot ${COFACTS_LINE_URL} 。`
}
