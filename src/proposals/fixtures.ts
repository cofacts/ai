import type { ProposalDraft } from './ProposalDraftPanel'
import type { AgentReview, ProcessItem } from './ProposalProcess'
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

/**
 * 假資料：一輪查核的過程（第 4 項，12/23 會議後改為中文與工具混排）。
 * 標題、摘要、交辦內容都是暫填的文字；工具順序參考現行的 get_single_cofacts_article → investigator →
 * verifier → 4 位 proofreader，實際步驟待 Johnson 對照現行流程修正。
 */
const agentsDone: Array<AgentReview> = [
  {
    party: 'kmt',
    label: '國民黨支持者觀點',
    status: 'done',
    summary: '「政府財務黑洞」容易被讀成指責執政黨，建議改成中性描述。',
    toolCallId: 'tool-kmt',
  },
  {
    party: 'dpp',
    label: '民進黨支持者觀點',
    status: 'done',
    summary: '沒有看到偏頗的用詞。',
    toolCallId: 'tool-dpp',
  },
  {
    party: 'tpp',
    label: '民眾黨支持者觀點',
    status: 'done',
    summary: '建議補上費率調整的機制，避免讀者以為不會漲保費。',
    toolCallId: 'tool-tpp',
  },
  {
    party: 'minor',
    label: '小黨支持者觀點',
    status: 'done',
    summary: '沒有看到偏頗的用詞。',
    toolCallId: 'tool-minor',
  },
]

export const processDone: Array<ProcessItem> = [
  {
    kind: 'text',
    id: 't1',
    text: '這則訊息說健保明年起停辦。我先讀取 Cofacts 上的原始訊息，再找官方資料確認。',
  },
  {
    kind: 'tool',
    id: 'read',
    status: 'done',
    title: '讀取 Cofacts 上的這則訊息',
    summary: '一段文字加一張新聞截圖，已有 12 人回報。',
  },
  {
    kind: 'tool',
    id: 'search',
    status: 'done',
    icon: 'search',
    title: '請 AI 查核員找衛福部、健保署的公告與近期新聞',
    summary: '找到 4 筆資料；截圖出自 2016 年的報導。',
    instruction:
      'Search for official statements from the Ministry of Health and Welfare (衛福部) and the National Health Insurance Administration (健保署) about whether NHI will be discontinued next year. Also find the original news article shown in the screenshot and its publish date.',
    sources: draft.evidence.map(({ title, url }) => ({ title, url })),
    toolCallId: 'tool-search',
  },
  {
    kind: 'text',
    id: 't2',
    text: '找到的資料都指出健保沒有要停辦，截圖是舊新聞。接著逐條確認每個說法都有來源。',
  },
  {
    kind: 'tool',
    id: 'verify',
    status: 'done',
    icon: 'fact_check',
    title: '請 AI 查核員逐條比對草稿裡的說法和來源',
    summary: '4 個說法都有來源支持；官方公告與財報可以直接引用。',
    instruction:
      'Claims:\n1. 健保明年不會停辦\n2. 截圖新聞出自 2016 年\n3. 安全準備金約 1.5 個月\n4. 低於 1 個月才需調整費率\nURLs: 4 筆（見上一步）',
    toolCallId: 'tool-verify',
  },
  {
    kind: 'text',
    id: 't3',
    text: '草稿寫好了。請 4 位代理人從不同立場檢視，看有沒有容易被讀成偏頗的用詞。',
  },
  {
    kind: 'tool',
    id: 'agents',
    status: 'done',
    beta: true,
    title: '請 4 位代理人從不同政治立場檢視草稿',
    summary: '4 位都看完了，依建議調整了兩處用詞。',
    agents: agentsDone,
  },
]

/** 英文 thinking（暫填）。AI 還在跑時只顯示最新一句。 */
export const thinkingDone: Array<string> = [
  'The user wants to fact-check a message claiming NHI will be discontinued next year. Let me read the article first.',
  'The message includes a screenshot of a news article. I need to find official statements and the original article date.',
  'The investigator found the MOHW clarification and the 2016 article. Now I should verify each claim against the sources.',
  'All claims are supported. Drafting the response, then sending it to the proofreaders.',
  'Two proofreaders suggested wording changes. Revising the draft accordingly.',
]

/** 同一輪，進行到代理人檢視：2 位看完、2 位還在看。 */
export const processActive: Array<ProcessItem> = processDone.map((item) =>
  item.kind === 'tool' && item.id === 'agents'
    ? {
        ...item,
        status: 'active',
        summary: undefined,
        agents: agentsDone.map((a, i) =>
          i < 2 ? a : { ...a, status: 'active', summary: undefined },
        ),
      }
    : item,
)

export const thinkingActive: Array<string> = [
  ...thinkingDone.slice(0, 4),
  'Waiting for proofreader_tpp and proofreader_minor_parties to finish their review…',
]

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
