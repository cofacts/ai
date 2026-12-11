// /article/:id/og.png: the share-preview card of one article, drawn with satori
// (JSX → SVG) and resvg (SVG → PNG, as wasm).
//
// REMINDER (cofacts/ai#210): Penpot has no board for this card yet. The layout is a
// proposal for the designer, and so is what it shows: the message text, how many
// replies say each reply type (「2 人認為含有不實訊息」), and 「N 人回報此訊息」.

import satori from 'satori'

import type { OgReplyTypeCount } from '@/routes/article.$id/-lib'
import { LOGO_PATHS } from '@/components/logo-paths'
import {
  NO_REPLY_TEXT,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  replyTypeCountText,
} from '@/routes/article.$id/-lib'

// Design tokens (src/styles/tokens.css, light theme). satori takes plain values, not CSS variables.
const COLOR = {
  textPrimary: '#111827', // neutral-900
  textSecondary: '#374151', // neutral-700
  surfaceRaised: '#f3f4f6', // neutral-100
  border: '#e5e7eb', // neutral-200
  brand: '#ffc840', // brand-400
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

function ArticleCard({
  text,
  articleType,
  imageDataUrl,
  replyTypeCounts,
  replyRequestCount,
}: ArticleCardProps) {
  const message =
    text === null
      ? '這則訊息的內容不公開。'
      : cardMessageText(text) ||
        MEDIA_LABEL[articleType] ||
        '（這則訊息沒有文字內容）'
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        background: '#ffffff',
        borderTop: `16px solid ${COLOR.brand}`,
        padding: '48px 64px',
        fontFamily: 'Noto Sans TC',
        color: COLOR.textPrimary,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <svg width={220} height={62} viewBox="0 0 110 31">
          {LOGO_PATHS.map(([isBrand, d], i) => (
            <path
              key={i}
              d={d}
              fill={isBrand ? COLOR.brand : COLOR.textPrimary}
            />
          ))}
        </svg>
        <div
          style={{
            display: 'flex',
            fontSize: 28,
            color: COLOR.textSecondary,
            background: COLOR.surfaceRaised,
            borderRadius: 8,
            padding: '6px 16px',
          }}
        >
          可疑訊息
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flex: 1,
          gap: 40,
          marginTop: 40,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'block',
            flex: 1,
            minWidth: 0,
            fontSize: 44,
            lineHeight: 1.5,
            lineClamp: 3,
            overflow: 'hidden',
          }}
        >
          {message}
        </div>
        {imageDataUrl && (
          <img
            src={imageDataUrl}
            width={300}
            height={300}
            style={{
              width: 300,
              height: 300,
              flexShrink: 0,
              objectFit: 'cover',
              borderRadius: 12,
              border: `2px solid ${COLOR.border}`,
            }}
          />
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 32,
          paddingTop: 24,
          borderTop: `2px solid ${COLOR.border}`,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, flex: 1 }}>
          {replyTypeCounts.length ? (
            replyTypeCounts.map((typeCount) => (
              <div
                key={typeCount.type}
                style={{
                  display: 'flex',
                  fontSize: 30,
                  fontWeight: 700,
                  color: COLOR.status[typeCount.type],
                  border: `2px solid ${COLOR.status[typeCount.type]}`,
                  borderRadius: 999,
                  padding: '4px 20px',
                }}
              >
                {replyTypeCountText(typeCount)}
              </div>
            ))
          ) : (
            <div
              style={{
                display: 'flex',
                fontSize: 30,
                color: COLOR.textSecondary,
              }}
            >
              {NO_REPLY_TEXT}
            </div>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexShrink: 0,
            marginLeft: 24,
            fontSize: 28,
            color: COLOR.textSecondary,
          }}
        >
          {`${replyRequestCount} 人回報此訊息`}
        </div>
      </div>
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
