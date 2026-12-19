import type { ProposalDraft } from './ProposalDraftPanel'

/** 假資料：一則常見的「健保要倒了」謠言的查核草稿。 */
export const draft: ProposalDraft = {
  version: 3,
  classification: 'RUMOR',
  conclusion:
    '健保沒有要在明年停辦。衛福部已說明這是錯誤訊息，健保財務雖有缺口，但有安全準備金與調整機制。',
  details:
    '1. 訊息說「健保明年起停辦」：衛福部 12 月 5 日新聞稿說明，沒有任何停辦規劃。\n\n2. 訊息說「健保已經虧空」：健保署公布的財務報告顯示，安全準備金仍有約 1.5 個月，法規要求低於 1 個月時才需調整費率。\n\n3. 訊息附的截圖來自 2016 年的新聞，和現在的狀況無關。',
  evidence: [
    {
      id: 'blog',
      title: '健保真的快倒了嗎？一次看懂財務數字',
      url: 'https://example-blog.tw/nhi-finance',
      type: 'blog',
      summary: '整理健保財務缺口的成因與歷年數字。',
    },
    {
      id: 'news',
      title: '2016 年新聞：健保財務警訊',
      url: 'https://news.example.com.tw/2016/nhi',
      type: 'news',
      summary: '訊息附的截圖出自這篇 2016 年的報導。',
    },
    {
      id: 'mohw',
      title: '衛福部澄清：健保不會停辦',
      url: 'https://www.mohw.gov.tw/cp-example.html',
      type: 'official',
      summary: '衛福部說明健保沒有任何停辦規劃。',
    },
    {
      id: 'nhi',
      title: '健保署全民健康保險財務報告',
      url: 'https://www.nhi.gov.tw/finance-report.pdf',
      type: 'original',
      summary: '安全準備金約 1.5 個月，低於 1 個月才需調整費率。',
    },
  ],
  readingTips:
    '看到「某制度要停了」的訊息，可以先到主管機關（這裡是衛福部）的新聞稿查證；也留意截圖上的日期，舊新聞常被重新轉傳。',
}
