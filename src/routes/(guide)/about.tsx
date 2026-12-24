import { Link, createFileRoute } from '@tanstack/react-router'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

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
import { getI18n } from '@/lib/i18n/i18n'
import { cn } from '@/lib/utils'

const PAGE_TITLE = msg`What is Cofacts`

// Content ported from rumors-site pages/about.js, unchanged.
const WHEN = [
  {
    id: 'fake-message',
    text: msg`You think that the messages you\nreceived may be fake`,
    image: fakeMessageImg,
  },
  {
    id: 'research',
    text: msg`You want to do research on false information.`,
    image: researchImg,
  },
  {
    id: 'parent',
    text: msg`Wanna help elders or friends who can’t fact-check information? Let the chatbot check them for you!`,
    image: parentImg,
  },
  {
    id: 'discuss',
    text: msg`You would like to absorb novel knowledge\nand see what topics are popular recently`,
    image: discussImg,
  },
]

const CORE_VALUES = [
  {
    id: 'immediate',
    title: msg`Instant fact-checking tool`,
    text: msg`Cofacts is committed to providing a simple solution to help frontline who suffering from misinformation, and news media workers, media literacy educators and journalists focus on their profession.`,
    image: immediateImg,
  },
  {
    id: 'freedom',
    title: msg`Free and Open`,
    text: msg`All of the source code and fact-checking replies are open and transparent to everyone. Cofacts encourage every citizen to contribute and collaborate; there would be no limit or qualification restriction in Cofacts fact-checking platform.`,
    image: freedomImg,
  },
  {
    id: 'media',
    title: msg`Media Literacy`,
    text: msg`Cofacts leads in media literacy education and fact-checking skills training. We encourage every individual to do research on information and face misinformation with an active attitude.`,
    image: mediaImg,
  },
]

/** /about — Cofacts 是什麼 (Penpot Guide what-1440). */
export const Route = createFileRoute('/(guide)/about')({
  loader: async ({ context }) => {
    const i18n = await getI18n(context.locale)
    return { title: i18n._(PAGE_TITLE) }
  },
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: loaderData.title }] : [],
  }),
  component: AboutPage,
})

const SECTION = 'mx-auto flex w-full flex-col gap-spacing-32 px-spacing-16'
const HEADING = 'text-center text-type-heading-m text-text-primary'

function AboutPage() {
  const { t } = useLingui()

  return (
    <main>
      <IntroHero current="/about" />
      <div className="flex flex-col gap-spacing-32 bg-surface-raised pt-spacing-32">
        <section className={cn(SECTION, 'max-w-[912px]')}>
          <iframe
            src="https://www.youtube-nocookie.com/embed/WfdfB7GyqMY"
            title={t`Cofacts fact-checking chatbot, combating misinformation by yourself!`}
            loading="lazy"
            allow="clipboard-write; encrypted-media; picture-in-picture"
            allowFullScreen
            className="mx-auto aspect-video w-full max-w-[871px]"
          />
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              {t`Cofacts is an information checking platform operated through crowd collaboration and chatbot to have discrete messages of unknown credibility carefully reviewed and discussed through the joint efforts of the public. Cofacts can respond to users' questions and requests 24/7 via chatbot. Our website displays all the information collected, and each selfless volunteer contributor can check out on their own results.`}
            </p>
            <p>
              {t`Cofacts is a citizen-initiated platform that is not affiliated to any political party or politicians. It opens the results to everyone and encourage crowd collaboration that people contribute their own skills to build a chatbot fact-checking for everyone.`}
            </p>
          </div>
        </section>

        <section className={cn(SECTION, 'max-w-[1025px]')}>
          <h2
            className={HEADING}
          >{t`How does misinformation be fact-checked?`}</h2>
          <LineTutorial />
        </section>

        <section className="flex flex-col items-center gap-spacing-32 bg-surface-base px-spacing-16 py-spacing-64">
          <h2
            className={HEADING}
          >{t`In what scenarios can Cofacts help you?`}</h2>
          <ul className="grid grid-cols-2 gap-spacing-24">
            {WHEN.map(({ id, text, image }) => (
              <li
                key={id}
                className="flex w-[160px] flex-col items-center md:w-[240px]"
              >
                {/* Penpot colors this text surface-inverse; text-primary is the text token. */}
                <p className="min-h-[56px] text-center text-type-body-m whitespace-pre-line text-text-primary">
                  {t(text)}
                </p>
                <img
                  src={image}
                  alt=""
                  className={cn(
                    'mt-auto aspect-[4/3] w-full object-contain',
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
            {t`Learn how to use Cofacts`}
          </Link>
        </section>

        {/* Not in Penpot. rumors-site draws this band dark with white icons, so it stays fixed-dark. */}
        <section
          data-surface="dark"
          className="-mt-spacing-32 flex flex-col items-center gap-spacing-32 bg-surface-dark-raised px-spacing-16 py-spacing-48"
        >
          <h2 className="text-center text-type-heading-m text-text-on-dark">
            {t`What is Cofacts core value?`}
          </h2>
          <ul className="grid w-full max-w-[1025px] gap-spacing-16 md:grid-cols-3 md:gap-spacing-24">
            {CORE_VALUES.map(({ id, title, text, image }) => (
              <li
                key={id}
                className="flex flex-col items-center gap-spacing-12 rounded-radius-10 border border-border-on-dark bg-surface-dark p-spacing-24 text-center md:p-spacing-32"
              >
                <img src={image} alt="" className="size-[120px]" />
                <h3 className="text-type-heading-xs text-text-on-dark">
                  {t(title)}
                </h3>
                <p className="text-type-body-m text-text-on-dark-muted">
                  {t(text)}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className={cn(SECTION, 'max-w-[912px]')}>
          <h2 className={HEADING}>{t`How Cofacts was born`}</h2>
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              {t`The core idea of this project is to make diverse voices easier to be listened to. We believe that fact-checking contents corresponding to rumors on the Internet, personal opinions and following reply articles are all "diverse voices". A person may believe online rumors because they have not been exposed to diverse voices, or are unwilling to reach to different voices. However, even if a person is willing to reach diverse voices, the threshold for actions remains very high.`}
            </p>
            <p>
              {t`On the other hand, for people who are used to fact-checking online news, checking all of suspicious LINE messages they receive is very time-consuming. Collaborative fact-checking database is like a jointly edited note. You can leave a response to whatever you fact-check and review in the note, so that when others receive the same message and want to check it, they do not have to start from scratch. Therefore, for people who are accustomed to and willing to do fact-checking and embrace diverse voices, a collaborative rumor-defying database can help them avoid repeated, consuming process.`}
            </p>
          </div>
        </section>

        <section className={cn(SECTION, 'max-w-[912px] pb-spacing-64')}>
          <h2 className={HEADING}>{t`Who we are`}</h2>
          <div className="flex flex-col gap-spacing-16 text-type-body-l text-text-primary">
            <p>
              {t`Cofacts is one of the projects initiated in g0v, a Taiwanese civic technology community, which encourages open source code, collaboration and open data. In 2016, the initiator proposed to develop the main program of the chatbot. With each volunteer's active and enthusiastic contributions in copywriting, developing, fact-checking, and designing, the project has been gradually accumulating results. Further, the value of the project is to encourage citizens to actively contribute to public affairs, and keep the positive, great ideas and energy continuously influencing our society.`}
            </p>
            <p>
              {t`Cofacts originated as an open-source project in 2016. In 2023, the core members of Cofacts established an NGO named Cofacts Association in Taiwan to sustain the Cofacts community.`}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
