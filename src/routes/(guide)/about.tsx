import { Link, createFileRoute } from '@tanstack/react-router'

import { IntroHero } from './-components/IntroHero'
import { LineTutorial } from './-components/LineTutorial'
import styles from './-about.module.css'
import discussImg from './-images/discuss.webp'
import fakeMessageImg from './-images/fakeMessage.webp'
import freedomImg from './-images/freedom.webp'
import immediateImg from './-images/immediate.webp'
import mediaImg from './-images/media.webp'
import parentImg from './-images/parent.webp'
import researchImg from './-images/research.webp'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Content ported from rumors-site pages/about.js, unchanged.
const WHEN = [
  { text: '想知道看起來很可疑的\n訊息是真是假？', image: fakeMessageImg },
  { text: '想做不實訊息的研究', image: researchImg },
  { text: '想幫助不會查證訊息的長輩或朋友？', image: parentImg },
  { text: '想看看最近大家都在\n討論什麼話題？', image: discussImg },
]

const CORE_VALUES = [
  {
    title: '即時工具',
    text: '提供方便工具幫助第一線查核可疑訊息，幫助相關媒體、教育人士，專注發揮所長，識別假訊息讓謠言止於智者。',
    image: immediateImg,
  },
  {
    title: '自由開放',
    text: '從平台的每一行程式碼，到查核回復都是公開平等給大眾，每一個人都可以貢獻，每一個人的查核意見也不受它限制。',
    image: freedomImg,
  },
  {
    title: '媒體識讀',
    text: '帶動媒體識讀教育與事實查核的能力，鼓勵人人做研究，一同討論各方意見，正面面對不實訊息。',
    image: mediaImg,
  },
]

/** /about — Cofacts 是什麼 (Penpot Guide what-1440). */
export const Route = createFileRoute('/(guide)/about')({
  head: () => ({ meta: [{ title: '什麼是 Cofacts 真的假的' }] }),
  component: AboutPage,
})

const SECTION = 'mx-auto flex w-full flex-col gap-spacing-32 px-spacing-16'
const HEADING = 'text-center text-type-heading-m text-text-primary'

function AboutPage() {
  return (
    <main>
      <IntroHero current="/about" />
      <div className="flex flex-col gap-spacing-32 bg-surface-raised pt-spacing-32">
        <section className={cn(SECTION, 'max-w-[912px]')}>
          <iframe
            src="https://www.youtube-nocookie.com/embed/WfdfB7GyqMY"
            title="Cofacts 真的假的聊天機器人・讓你闢謠靠自己！"
            loading="lazy"
            allow="clipboard-write; encrypted-media; picture-in-picture"
            allowFullScreen
            className="mx-auto aspect-video w-full max-w-[871px]"
          />
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              Cofacts
              真的假的是一個透過群眾協作以及聊天機器人來做事實查核的可疑訊息查證平台，讓每一個不確定真假的訊息，都能透過群眾的共同努力，被好好檢視跟查核討論。Cofacts
              真的假的 透過聊天機器人能
              24小時，不間斷地回應使用者疑惑的可疑訊息；另一方面，我們的網站平台呈現所有被收錄的訊息，每一位無私貢獻的志工都能查核表達自己查到的資料。
            </p>
            <p>
              Cofacts是一個公民發起的平台，不隸屬於任何政黨或是政治人物，成果開放由所有人一起共享，讓所有人一起努力，貢獻各自的技能，讓機器人可以為您查證不實訊息的方法。
            </p>
          </div>
        </section>

        <section className={cn(SECTION, 'max-w-[1025px]')}>
          <h2 className={HEADING}>可疑訊息怎麼被查核的？</h2>
          <LineTutorial />
        </section>

        <section className="flex flex-col items-center gap-spacing-32 bg-surface-base px-spacing-16 py-spacing-64">
          <h2 className={HEADING}>Cofacts 在什麼時候能幫上忙？</h2>
          <ul className="grid grid-cols-2 gap-spacing-24">
            {WHEN.map(({ text, image }) => (
              <li
                key={text}
                className="flex w-[160px] flex-col items-center md:w-[240px]"
              >
                {/* Penpot colors this text surface-inverse; text-primary is the text token. */}
                <p className="min-h-[56px] text-center text-type-body-m whitespace-pre-line text-text-primary">
                  {text}
                </p>
                <img
                  src={image}
                  alt=""
                  className={cn(
                    'aspect-[4/3] w-full object-contain',
                    styles.invertInDark,
                  )}
                />
              </li>
            ))}
          </ul>
          <Link
            to="/tutorial"
            className={buttonVariants({ variant: 'primary', size: 'lg' })}
          >
            快來了解 Cofacts 怎麼使用吧
          </Link>
        </section>

        {/* Not in Penpot. rumors-site draws this band dark with white icons, so it stays fixed-dark. */}
        <section
          data-surface="dark"
          className="-mt-spacing-32 flex flex-col items-center gap-spacing-32 bg-surface-dark-raised px-spacing-16 py-spacing-48"
        >
          <h2 className="text-center text-type-heading-m text-text-on-dark">
            Cofacts 的核心價值是?
          </h2>
          <ul className="grid w-full max-w-[1025px] gap-spacing-16 md:grid-cols-3 md:gap-spacing-24">
            {CORE_VALUES.map(({ title, text, image }) => (
              <li
                key={title}
                className="flex flex-col items-center gap-spacing-12 rounded-radius-10 border border-border-on-dark bg-surface-dark p-spacing-24 text-center md:p-spacing-32"
              >
                <img src={image} alt="" className="size-[120px]" />
                <h3 className="text-type-heading-xs text-text-on-dark">
                  {title}
                </h3>
                <p className="text-type-body-m text-text-on-dark-muted">
                  {text}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className={cn(SECTION, 'max-w-[912px]')}>
          <h2 className={HEADING}>Cofacts 怎麼誕生的？</h2>
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              這個專案最核心的想法，就是希望讓「不同的聲音」更容易被看見。網路謠言相對應的闢謠文章、以及個人意見與相對應得「回覆」文，都是一種「不同的聲音」。一個人會去相信網路謠言，或許是因為他沒有接觸過不同的聲音，或不願意去接觸不同的聲音。只是，即使一個人樂意接觸不同的聲音，其實門檻還是很高的。
            </p>
            <p>
              對於已經習慣於查證網路消息的人們而言。若在收到每一種轉傳來的 LINE
              訊息之後，都要自己花時間一筆一筆查證，會非常地花時間。協作型闢謠資料庫就像是個共筆，大家查到什麼就寫成回應放進去，之後收到同一訊息的人如果也想要查證，就不用從零開始。因此，對於已經習慣也願意查證、擁抱「不同的聲音」的人，協作型闢謠資料庫能幫這些人少走很多冤枉路。
            </p>
          </div>
        </section>

        <section className={cn(SECTION, 'max-w-[912px] pb-spacing-64')}>
          <h2 className={HEADING}>我們是誰？</h2>
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              Cofacts 是台灣公民科技社群 g0v
              的其中一個專案，鼓勵開放原始碼、群眾協作。團隊成員，包含發起人在內，都是在正職工作之餘參加這個專案，憑藉著大家自主熱心的貢獻，有人寫文案、有人寫程式、有人查證謠言、有人製圖設計，慢慢開發出的成果。每個人都是自發性地盡一己之力，貢獻到公眾領域。
            </p>
            <p>
              Cofacts 開源專案開始於 2016 年。2023 年，Cofacts
              工作小組成立社團法人台灣實科協會，持續營運 Cofacts 社群。
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
