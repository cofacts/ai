import { Accessories, BustPose, Face, FacialHair, Hair } from 'react-peeps'

export interface OpenPeepsAvatarData {
  accessory?: string
  body?: string
  face?: string
  hair?: string
  facialHair?: string
  backgroundColor?: string
  backgroundColorIndex?: number
  flip?: boolean
}

export const COFACTS_AVATAR_COLORS = [
  '#fb5959',
  '#ff7b7b',
  '#ff8a00',
  '#ffb600',
  '#ffea29',
  '#00b172',
  '#00d88b',
  '#4ff795',
  '#2079f0',
  '#2daef7',
  '#5fd8ff',
  '#966dee',
] as const

export const DEFAULT_OPEN_PEEPS_BG = '#ffea29'

export const OPEN_PEEPS_OPTIONS = {
  accessory: Object.keys(Accessories),
  body: Object.keys(BustPose),
  face: Object.keys(Face),
  hair: Object.keys(Hair),
  facialHair: Object.keys(FacialHair),
} as const

export type OpenPeepsPieceKey = keyof typeof OPEN_PEEPS_OPTIONS

const accessoryKeys = new Set(OPEN_PEEPS_OPTIONS.accessory)
const bodyKeys = new Set(OPEN_PEEPS_OPTIONS.body)
const faceKeys = new Set(OPEN_PEEPS_OPTIONS.face)
const hairKeys = new Set(OPEN_PEEPS_OPTIONS.hair)
const facialHairKeys = new Set(OPEN_PEEPS_OPTIONS.facialHair)
const allowedColors = new Set<string>(COFACTS_AVATAR_COLORS)

export function sanitizeOpenPeepsData(
  raw: string | OpenPeepsAvatarData | null | undefined,
): OpenPeepsAvatarData | null {
  if (!raw) return null
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!parsed || typeof parsed !== 'object') return null
  const data = parsed as Record<string, unknown>
  const backgroundColor =
    typeof data.backgroundColor === 'string' &&
    allowedColors.has(data.backgroundColor)
      ? data.backgroundColor
      : undefined
  const backgroundColorIndex =
    typeof data.backgroundColorIndex === 'number' &&
    Number.isFinite(data.backgroundColorIndex) &&
    data.backgroundColorIndex >= 0 &&
    data.backgroundColorIndex <= 1
      ? data.backgroundColorIndex
      : undefined

  return {
    accessory:
      typeof data.accessory === 'string' && accessoryKeys.has(data.accessory)
        ? data.accessory
        : undefined,
    body:
      typeof data.body === 'string' && bodyKeys.has(data.body)
        ? data.body
        : undefined,
    face:
      typeof data.face === 'string' && faceKeys.has(data.face)
        ? data.face
        : undefined,
    hair:
      typeof data.hair === 'string' && hairKeys.has(data.hair)
        ? data.hair
        : undefined,
    facialHair:
      typeof data.facialHair === 'string' && facialHairKeys.has(data.facialHair)
        ? data.facialHair
        : undefined,
    ...(backgroundColor !== undefined ? { backgroundColor } : {}),
    ...(backgroundColorIndex !== undefined ? { backgroundColorIndex } : {}),
    flip: typeof data.flip === 'boolean' ? data.flip : false,
  }
}

export function getOpenPeepsBackgroundColor(
  data: OpenPeepsAvatarData | null,
): string {
  if (data?.backgroundColor && allowedColors.has(data.backgroundColor)) {
    return data.backgroundColor
  }
  if (
    data &&
    typeof data.backgroundColorIndex === 'number' &&
    Number.isFinite(data.backgroundColorIndex)
  ) {
    const idx = Math.floor(
      COFACTS_AVATAR_COLORS.length * data.backgroundColorIndex,
    )
    return (
      COFACTS_AVATAR_COLORS[
        Math.max(0, Math.min(COFACTS_AVATAR_COLORS.length - 1, idx))
      ] ?? DEFAULT_OPEN_PEEPS_BG
    )
  }
  return DEFAULT_OPEN_PEEPS_BG
}

function pickRandom<T>(items: ReadonlyArray<T>): T {
  return items[Math.floor(Math.random() * items.length)] as T
}

export function generateRandomOpenPeepsAvatar(): OpenPeepsAvatarData {
  return {
    accessory:
      Math.random() >= 0.5 ? pickRandom(OPEN_PEEPS_OPTIONS.accessory) : 'None',
    body: pickRandom(OPEN_PEEPS_OPTIONS.body),
    face: pickRandom(OPEN_PEEPS_OPTIONS.face),
    hair: pickRandom(OPEN_PEEPS_OPTIONS.hair),
    facialHair:
      Math.random() >= 0.5 ? pickRandom(OPEN_PEEPS_OPTIONS.facialHair) : 'None',
    backgroundColor: pickRandom(COFACTS_AVATAR_COLORS),
    flip: Math.random() >= 0.5,
  }
}
