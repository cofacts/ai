// Noto Sans TC and SC (SIL OFL 1.1, see ./fonts/OFL.txt) for /article/:id/og.png.
//
// `?base64` (base64Import in vite.config.ts) puts each font into the server bundle,
// so it ships inside .output/ with no Nitro asset config and no download at runtime.
// The whole font is used, not a subset: a reported message can hold any
// character. Only og.png imports this module, and it does so with import(), so
// the ~25 MB of fonts are loaded on the first card, not with every page.
//
// The card is set in Noto Sans TC. Noto Sans SC is only the fallback for the
// simplified characters TC lacks (「觉、们、这」, common in the transcripts of video
// and audio messages): satori draws each character in the first font that has it,
// so a character TC has keeps TC's form. Only Regular, because only the message
// text can hold such characters, and it is set at 400.

import bold from './fonts/NotoSansTC-Bold.ttf?base64'
import regular from './fonts/NotoSansTC-Regular.ttf?base64'
import scRegular from './fonts/NotoSansSC-Regular.ttf?base64'

export const OG_FONT_FAMILY = 'Noto Sans TC'

export const ogFonts = [
  {
    name: OG_FONT_FAMILY,
    data: Buffer.from(regular, 'base64'),
    weight: 400 as const,
    style: 'normal' as const,
  },
  {
    name: OG_FONT_FAMILY,
    data: Buffer.from(bold, 'base64'),
    weight: 700 as const,
    style: 'normal' as const,
  },
  {
    name: 'Noto Sans SC',
    data: Buffer.from(scRegular, 'base64'),
    weight: 400 as const,
    style: 'normal' as const,
  },
]
