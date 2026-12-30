/**
 * [提案] 使用者研究（2026-12）第 8 項：公開範圍由使用者自選。
 *
 * 暫緩（12/23 會議）：對話是否公開、公開範圍切換先不做，頁面預覽與入口已不再使用這個元件；
 * 保留在 Storybook 供日後參考。
 *
 * Checkers wanted to read others' AI chats but worried about their own being read. One setting
 * for the whole account, at the bottom of the check list (查核紀錄): 公開 shows other checkers
 * the chats with the user's name, 匿名 shows them without it. Switching to 公開 asks first in a
 * dialog that says what becomes visible. The welcome screen repeats the current setting in one
 * line that opens the same menu.
 *
 * Which one is the default is still for the team to decide; the stories show both. Uses
 * DropdownMenu and Dialog (both not in Penpot yet). Fake: nothing is saved.
 */
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

export type Visibility = 'public' | 'anonymous'

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: '公開',
  anonymous: '匿名',
}

const VISIBILITY_HELP: Record<Visibility, string> = {
  public: '其他查核者看得到對話內容和你的名字',
  anonymous: '其他查核者看得到對話內容，但不會顯示你的名字',
}

/** The setting, as a row at the bottom of the check list. */
export function ProposalVisibility({
  value,
  onChange,
  open,
  onOpenChange,
}: {
  value: Visibility
  onChange: (value: Visibility) => void
  /** The menu's open state, so the welcome screen's note can open it too. */
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [confirming, setConfirming] = useState(false)

  return (
    <>
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex w-full items-center gap-spacing-8 rounded-radius-10 p-spacing-8 text-left text-text-secondary transition-colors hover:bg-surface-base hover:text-text-primary"
            />
          }
        >
          <MaterialIcon
            name={value === 'public' ? 'group' : 'lock'}
            size={20}
            className="shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-type-ui-xs text-text-tertiary">
              對話公開範圍
            </span>
            <span className="block text-type-ui-s text-text-primary">
              {VISIBILITY_LABELS[value]}
            </span>
          </span>
          <MaterialIcon
            name="arrow_drop_down"
            className="shrink-0"
            aria-hidden="true"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" className="w-[240px]">
          <DropdownMenuRadioGroup
            value={value}
            onValueChange={(next: Visibility) => {
              // Going public asks first; going anonymous needs no confirmation.
              if (next === 'public' && value !== 'public') setConfirming(true)
              else onChange(next)
            }}
          >
            {(['anonymous', 'public'] as const).map((v) => (
              <DropdownMenuRadioItem
                key={v}
                value={v}
                className="items-start py-spacing-8"
              >
                <span className="space-y-spacing-4">
                  <span className="block">{VISIBILITY_LABELS[v]}</span>
                  <span className="block text-type-caption text-text-secondary">
                    {VISIBILITY_HELP[v]}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle className="text-type-heading-xs text-text-primary">
            改為公開對話？
          </DialogTitle>
          <DialogDescription className="text-type-body-s text-text-secondary">
            其他查核者會看到你所有查核對話的內容和你的名字，包括之前的對話。之後可以隨時改回匿名。
          </DialogDescription>
          <div className="flex justify-end gap-spacing-8">
            <DialogClose render={<Button variant="outline">取消</Button>} />
            <Button
              onClick={() => {
                onChange('public')
                setConfirming(false)
              }}
            >
              確定公開
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** One line on the welcome screen: the current setting, which opens the menu. */
export function ProposalVisibilityNote({
  value,
  onOpen,
}: {
  value: Visibility
  onOpen: () => void
}) {
  return (
    <p className="text-center text-type-caption text-text-secondary">
      <MaterialIcon
        name={value === 'public' ? 'group' : 'lock'}
        size={16}
        className="mr-spacing-4 inline-block align-[-3px] text-text-tertiary"
        aria-hidden="true"
      />
      你的查核對話目前是「{VISIBILITY_LABELS[value]}」：
      {VISIBILITY_HELP[value]}。
      <button
        type="button"
        onClick={onOpen}
        className="ml-spacing-4 text-text-link underline"
      >
        更改
      </button>
    </p>
  )
}
