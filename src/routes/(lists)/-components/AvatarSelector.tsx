import { createElement, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Accessories, BustPose, Face, FacialHair, Hair } from 'react-peeps'
import type { ComponentType } from 'react'

import type { OpenPeepsAvatarData, OpenPeepsPieceKey } from '@/lib/openPeeps'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  COFACTS_AVATAR_COLORS,
  getOpenPeepsBackgroundColor,
} from '@/lib/openPeeps'
import { cn } from '@/lib/utils'

const PIECE_CONFIG: ReadonlyArray<{
  key: OpenPeepsPieceKey
  pieces: Record<string, ComponentType>
  viewBox: string
  label: ReturnType<typeof msg>
}> = [
  {
    key: 'accessory',
    pieces: Accessories as Record<string, ComponentType>,
    viewBox: '-75 -125 500 400',
    label: msg`Accessory`,
  },
  {
    key: 'body',
    pieces: BustPose as Record<string, ComponentType>,
    viewBox: '0 150 1200 1200',
    label: msg`Body`,
  },
  {
    key: 'face',
    pieces: Face as Record<string, ComponentType>,
    viewBox: '0 -20 300 400',
    label: msg`Face`,
  },
  {
    key: 'hair',
    pieces: Hair as Record<string, ComponentType>,
    viewBox: '-10 -100 550 750',
    label: msg`Hair`,
  },
  {
    key: 'facialHair',
    pieces: FacialHair as Record<string, ComponentType>,
    viewBox: '-50 -100 500 400',
    label: msg`Facial Hair`,
  },
]

type AvatarSelectorProps = {
  avatarData: OpenPeepsAvatarData
  onChange: (next: OpenPeepsAvatarData) => void
  onShuffle: () => void
}

export function AvatarSelector({
  avatarData,
  onChange,
  onShuffle,
}: AvatarSelectorProps) {
  const { t } = useLingui()
  const activeBg = getOpenPeepsBackgroundColor(avatarData)

  return (
    <div className="flex flex-wrap items-center justify-center gap-spacing-8">
      {PIECE_CONFIG.map(({ key, pieces, viewBox, label }) => (
        <PiecePicker
          key={key}
          title={t(label)}
          pieces={pieces}
          viewBox={viewBox}
          selected={avatarData[key]}
          background={activeBg}
          onSelect={(value) => onChange({ ...avatarData, [key]: value })}
        />
      ))}

      <ColorPicker
        selected={activeBg}
        onSelect={(backgroundColor) =>
          onChange({
            ...avatarData,
            backgroundColor,
            backgroundColorIndex: undefined,
          })
        }
      />

      <Button
        type="button"
        variant="outline"
        size="sm"
        iconStart="flip"
        aria-pressed={Boolean(avatarData.flip)}
        aria-label={t`Flip horizontally`}
        onClick={() => onChange({ ...avatarData, flip: !avatarData.flip })}
        className={cn(
          avatarData.flip && 'border-border-strong bg-surface-selected',
        )}
      />

      <Button
        type="button"
        variant="outline"
        size="sm"
        iconStart="casino"
        aria-label={t`Random avatar`}
        onClick={onShuffle}
      />
    </div>
  )
}

function PiecePicker({
  title,
  pieces,
  viewBox,
  selected,
  background,
  onSelect,
}: {
  title: string
  pieces: Record<string, ComponentType>
  viewBox: string
  selected: string | undefined
  /** The avatar's own color: the black line art is unreadable on a dark surface. */
  background: string
  onSelect: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const options = Object.keys(pieces)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(open && 'border-border-strong bg-surface-selected')}
          >
            {title}
          </Button>
        }
      />
      <PopoverContent
        aria-label={title}
        className="w-[320px] max-w-[calc(100vw-2rem)] p-spacing-12"
      >
        <div className="grid max-h-[240px] grid-cols-4 gap-spacing-8 overflow-y-auto overscroll-contain p-spacing-4">
          {options.map((value) => {
            const isSelected = selected === value
            const Piece = pieces[value]
            return (
              <button
                key={value}
                type="button"
                aria-label={value}
                aria-pressed={isSelected}
                onClick={() => {
                  onSelect(value)
                  setOpen(false)
                }}
                className={cn(
                  'flex aspect-square cursor-pointer items-center justify-center rounded-radius-5 border border-border-subtle p-spacing-4 hover:border-border-control',
                  isSelected &&
                    'ring-2 ring-border-strong ring-offset-2 ring-offset-surface-base',
                )}
                style={{ backgroundColor: background }}
              >
                <svg
                  className="size-spacing-48"
                  viewBox={viewBox}
                  aria-hidden="true"
                >
                  {Piece ? createElement(Piece) : null}
                </svg>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function ColorPicker({
  selected,
  onSelect,
}: {
  selected: string
  onSelect: (color: string) => void
}) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t`Background color`}
            className={cn(
              'gap-spacing-4',
              open && 'border-border-strong bg-surface-selected',
            )}
          >
            <span
              aria-hidden="true"
              className="size-spacing-16 rounded-radius-5 border border-border-control"
              style={{ backgroundColor: selected }}
            />
          </Button>
        }
      />
      <PopoverContent
        aria-label={t`Background color`}
        className="w-[240px] max-w-[calc(100vw-2rem)] p-spacing-12"
      >
        <div className="grid grid-cols-4 gap-spacing-8 p-spacing-4">
          {COFACTS_AVATAR_COLORS.map((color, index) => {
            const isSelected = selected === color
            return (
              <button
                key={color}
                type="button"
                aria-label={t`Color ${index + 1}`}
                aria-pressed={isSelected}
                onClick={() => {
                  onSelect(color)
                  setOpen(false)
                }}
                className={cn(
                  'flex h-[40px] cursor-pointer items-center justify-center rounded-radius-5 border border-border-control text-text-on-accent',
                  isSelected && 'border-2 border-border-strong',
                )}
                style={{ backgroundColor: color }}
              >
                {isSelected && <MaterialIcon name="check" size={16} />}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
