import type { ProposalDraft } from './ProposalDraftPanel'
import type { ProcessStage } from './ProposalProcess'
import type { ProposalSession } from './ProposalSessionList'
import type { PastedMessage } from './ProposalEntry'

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

/** 假資料：一輪查核的過程（第 4 項）。 */
export const stagesDone: Array<ProcessStage> = [
  {
    id: 'read',
    label: '讀取訊息',
    status: 'done',
    detail: '讀取 Cofacts 上的這則訊息：說健保明年起停辦，附了一張新聞截圖。',
  },
  {
    id: 'search',
    label: '找資料',
    status: 'done',
    detail:
      '搜尋衛福部、健保署的公告與近期新聞，找到 4 筆相關資料；截圖出自 2016 年的報導。',
    sources: draft.evidence.map(({ title, url }) => ({ title, url })),
  },
  {
    id: 'verify',
    label: '檢查來源',
    status: 'done',
    detail: '逐條確認每個說法都有來源支持；官方公告與財務報告可以直接引用。',
    actions: [
      { label: '逐條比對結果', icon: 'fact_check', toolCallId: 'tool-verify' },
    ],
  },
  {
    id: 'agents',
    label: '請 4 位代理人檢視',
    status: 'done',
    beta: true,
    detail:
      '從四種政治立場常見的論點檢視草稿，調整了兩處可能被讀成偏頗的用詞。',
    actions: [
      {
        label: '國民黨支持者觀點',
        party: 'kmt',
        toolCallId: 'tool-kmt',
      },
      {
        label: '民進黨支持者觀點',
        party: 'dpp',
        toolCallId: 'tool-dpp',
      },
      {
        label: '民眾黨支持者觀點',
        party: 'tpp',
        toolCallId: 'tool-tpp',
      },
      {
        label: '小黨支持者觀點',
        party: 'minor',
        toolCallId: 'tool-minor',
      },
    ],
  },
  {
    id: 'draft',
    label: '撰寫草稿',
    status: 'done',
    detail: '依查核結果寫成草稿，分類為「含有不實訊息」。',
  },
]

/** 同一輪，進行到「請代理人檢視」。 */
export const stagesActive: Array<ProcessStage> = stagesDone.map((s, i) =>
  i < 3
    ? s
    : i === 3
      ? {
          ...s,
          status: 'active',
          detail: undefined,
          actions: s.actions?.slice(0, 2),
        }
      : { ...s, status: 'pending', detail: undefined },
)

/** 假資料：使用者貼上的那則 Cofacts 訊息（第 5 項）。 */
export const article: PastedMessage = {
  articleType: 'TEXT',
  text: '【緊急轉發】健保明年起停辦！健保署已經虧空，以後看病全部自費，大家趕快去把該看的病看一看，轉給家人朋友！',
  factCheckCount: 0,
  communityDemandCount: 12,
  href: 'https://cofacts.tw/article/2zn1u8mdq7dp6',
}

/** 假資料：查核紀錄（第 7 項）。s1 是目前這則。 */
export const sessions: Array<ProposalSession> = [
  {
    id: 's1',
    title: '【緊急轉發】健保明年起停辦！健保署已經虧空，以後看病全部自費',
    dateLabel: '12月18日',
    sent: false,
  },
  {
    id: 's2',
    title: '新冠疫苗第五劑會造成心肌炎，衛福部隱瞞數據',
    dateLabel: '12月16日',
    sent: true,
  },
  {
    id: 's3',
    title: '颱風假停班停課通知截圖',
    titleFromAi: true,
    kind: 'image',
    dateLabel: '12月12日',
    sent: false,
  },
  {
    id: 's7',
    title: '路人拍到的高鐵車廂冒煙影片',
    titleFromAi: true,
    kind: 'video',
    dateLabel: '12月10日',
    sent: true,
  },
  {
    id: 's8',
    title: '自稱銀行專員的語音：帳戶將被凍結',
    titleFromAi: true,
    kind: 'audio',
    dateLabel: '12月9日',
    sent: false,
  },
  {
    id: 's4',
    title: '台電宣布明年電價調漲 30%',
    dateLabel: '12月9日',
    sent: true,
  },
  {
    id: 's5',
    title: '某購物網站限時領取三千元購物金',
    titleFromAi: true,
    kind: 'link',
    dateLabel: '12月3日',
    sent: true,
  },
  {
    id: 's6',
    title: '喝溫鹽水可以預防流感，醫生都不會告訴你',
    dateLabel: '11月28日',
    sent: true,
  },
]
