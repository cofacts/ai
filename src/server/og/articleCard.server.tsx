// /article/:id/og.png: the share-preview card of one article, drawn with satori
// (JSX → SVG) and resvg (SVG → PNG, as wasm).
//
// The layout is shulusama's (cofacts/ai#210, not in Penpot). LINE shows the card about
// 240px wide, a fifth of its size, so the text is large and there is little of it: the
// message in 2 lines, how many people reported it, and how many replies say each type.

import satori from 'satori'

import type { OgReplyTypeCount } from '@/routes/article.$id/-lib'
import { WORDMARK_PATHS } from '@/components/logo-wordmark-paths'
import {
  NO_REPLY_TEXT,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  OG_REPLY_TYPE_LABEL,
} from '@/routes/article.$id/-lib'

// Design tokens (src/styles/tokens.css, light theme). satori takes plain values, not CSS variables.
const COLOR = {
  textPrimary: '#111827', // neutral-900
  textSecondary: '#374151', // neutral-700
  textTertiary: '#4b5563', // neutral-600
  textMuted: '#6b7280', // neutral-500
  surface: '#ffffff',
  surfaceRaised: '#f3f4f6', // neutral-100
  border: '#e5e7eb', // neutral-200
  brand: '#ffb600', // brand-500-main
  status: {
    RUMOR: '#df3324', // red-700
    NOT_RUMOR: '#06865b', // green-700
    OPINIONATED: '#1673d1', // blue-600
    NOT_ARTICLE: '#7c45d6', // purple-600
  },
} satisfies Record<string, unknown>

export type ArticleCardProps = {
  /** The message text; null for BLOCKED, whose content must not be shown. */
  text: string | null
  articleType: string
  /** A JPEG data URL of the image message, or null. */
  imageDataUrl: string | null
  /** ogReplyTypeCounts: one label per reply type, most first. */
  replyTypeCounts: ReadonlyArray<OgReplyTypeCount>
  replyRequestCount: number
}

const MEDIA_LABEL: Record<string, string> = {
  VIDEO: '（影片訊息）',
  AUDIO: '（聲音訊息）',
  IMAGE: '（圖片訊息）',
}

// Emoji, with their variation selectors, keycaps, skin tones and flag letters
// (regional indicators): the card's fonts have none of them, so satori would draw
// each as □ (「💋1.」→「□1.」). 「1️⃣」 keeps its 1.
const EMOJI =
  /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u20E3/gu

// Format characters (\p{Cf}): zero-width spaces, BOMs, direction marks, soft
// hyphens, and the ZWJs and tag characters inside emoji. They take no space in
// text, but satori would draw each as □.
const FORMAT = /\p{Cf}/gu

/**
 * The message as the card draws it: on one line, without the emoji and format
 * characters the card's fonts can't draw. Letters outside the fonts (e.g.
 * Ukrainian І) are rare and still □.
 */
export function cardMessageText(text: string) {
  return text.replace(EMOJI, '').replace(FORMAT, '').replace(/\s+/g, ' ').trim()
}

/** Cofacts 真的假的 on one line, as in IntroHero. */
function Wordmark({ width }: { width: number }) {
  return (
    <svg
      width={width}
      height={(width * 39) / 368}
      viewBox="0 0 368 39"
      style={{ flexShrink: 0 }}
    >
      {WORDMARK_PATHS.map(([isBrand, d], i) => (
        <path key={i} d={d} fill={isBrand ? COLOR.brand : COLOR.textPrimary} />
      ))}
    </svg>
  )
}

/** 「可疑訊息」 and 「N 人回報」. */
function ReportCount({ count }: { count: number }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        fontSize: 48,
        whiteSpace: 'nowrap',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: 72,
          padding: '0 24px',
          borderRadius: 12,
          background: COLOR.surfaceRaised,
          color: COLOR.textSecondary,
        }}
      >
        可疑訊息
      </div>
      <div style={{ display: 'flex', color: COLOR.textMuted }}>
        {`${count} 人回報`}
      </div>
    </div>
  )
}

/** Under the line: a pill with the number of replies of each type, or that there are none. */
function ReplyTypes({
  counts,
  columns,
}: {
  counts: ArticleCardProps['replyTypeCounts']
  columns: 1 | 2
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        // At most 4 types, so 2 rows of 2, or 4 rows beside the image.
        gap: columns === 2 ? '24px 40px' : 16,
        paddingTop: 32,
        borderTop: `2px solid ${COLOR.border}`,
        fontSize: 48,
        fontWeight: 700,
      }}
    >
      {counts.length ? (
        counts.map(({ type, count }) => (
          <div
            key={type}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              height: 72,
              width: columns === 2 ? 516 : '100%',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 6,
                height: 72,
                padding: '0 28px',
                borderRadius: 36,
                background: COLOR.status[type],
                color: COLOR.surface,
                // Less than the height: the font sits low in its line, so this centers the digits.
                lineHeight: '66px',
              }}
            >
              {count}
              <span style={{ fontSize: 24, fontWeight: 400 }}>人</span>
            </div>
            {OG_REPLY_TYPE_LABEL[type]}
          </div>
        ))
      ) : (
        <div
          style={{
            display: 'flex',
            lineHeight: '60px',
            color: COLOR.textTertiary,
          }}
        >
          {NO_REPLY_TEXT}
        </div>
      )}
    </div>
  )
}

const CARD_STYLE = {
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  display: 'flex',
  background: COLOR.surface,
  borderTop: `16px solid ${COLOR.brand}`,
  padding: '32px 64px 48px',
  fontFamily: 'Noto Sans TC',
  color: COLOR.textPrimary,
} as const

function ArticleCard({
  text,
  articleType,
  imageDataUrl,
  replyTypeCounts,
  replyRequestCount,
}: ArticleCardProps) {
  const message = text === null ? '' : cardMessageText(text)

  // An image with no text: the image itself is the message, so it takes the card's height.
  if (imageDataUrl && !message) {
    return (
      <div style={{ ...CARD_STYLE, gap: 48 }}>
        <img
          src={imageDataUrl}
          width={480}
          height={534}
          style={{
            width: 480,
            height: 534,
            flexShrink: 0,
            objectFit: 'cover',
            // Mostly tall screenshots, whose point is near the top.
            objectPosition: 'top',
            borderRadius: 12,
          }}
        />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Wordmark width={472} />
            <ReportCount count={replyRequestCount} />
          </div>
          <ReplyTypes counts={replyTypeCounts} columns={1} />
        </div>
      </div>
    )
  }

  return (
    <div style={{ ...CARD_STYLE, flexDirection: 'column' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {/* A count of 4 digits or more needs some of the logo's room. */}
        <Wordmark width={replyRequestCount < 1000 ? 538 : 472} />
        <ReportCount count={replyRequestCount} />
      </div>
      <div style={{ display: 'flex', flex: 1, gap: 40, marginTop: 40 }}>
        <div
          style={{
            display: 'block',
            flex: 1,
            minWidth: 0,
            fontSize: 60,
            lineHeight: 1.4,
            lineClamp: 2,
            overflow: 'hidden',
            wordBreak: 'break-word',
            color: text === null ? COLOR.textMuted : COLOR.textPrimary,
          }}
        >
          {text === null
            ? '這則訊息的內容不公開。'
            : message || MEDIA_LABEL[articleType] || '（這則訊息沒有文字內容）'}
        </div>
        {imageDataUrl && (
          <img
            src={imageDataUrl}
            width={168}
            height={168}
            style={{
              width: 168,
              height: 168,
              flexShrink: 0,
              objectFit: 'cover',
              borderRadius: 12,
            }}
          />
        )}
      </div>
      <ReplyTypes counts={replyTypeCounts} columns={2} />
    </div>
  )
}

/** The card as a PNG. Loads the fonts and resvg on the first card. */
export async function renderArticleCard(props: ArticleCardProps) {
  const [{ ogFonts }, { svgToPng }] = await Promise.all([
    import('./fonts.server'),
    import('./resvg.server'),
  ])
  const svg = await satori(<ArticleCard {...props} />, {
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts: ogFonts,
  })
  return svgToPng(svg)
}
