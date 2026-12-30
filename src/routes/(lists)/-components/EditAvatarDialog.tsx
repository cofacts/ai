import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { AVATAR_TYPES } from '../-user.functions'
import { AvatarSelector } from './AvatarSelector'
import type { AvatarType, SelfAvatarOptions } from '../-user.functions'
import type { OpenPeepsAvatarData } from '@/lib/openPeeps'
import { DialogCloseButton } from '@/components/DialogCloseButton'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs'
import {
  generateRandomOpenPeepsAvatar,
  sanitizeOpenPeepsData,
} from '@/lib/openPeeps'

export type EditAvatarValues = {
  avatarType: AvatarType
  avatarData: OpenPeepsAvatarData | null
}

type EditAvatarDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: SelfAvatarOptions | null | undefined
  userName: string
  currentAvatarUrl: string | null
  loading?: boolean
  loadError?: boolean
  submitting?: boolean
  saveError?: string | null
  onSubmit: (values: EditAvatarValues) => void
}

/**
 * Dialog for changing the current user's avatar source and OpenPeeps illustration.
 * Preview URLs for Gravatar, Facebook and GitHub are computed server-side.
 */
export function EditAvatarDialog({
  open,
  onOpenChange,
  options,
  userName,
  currentAvatarUrl,
  loading = false,
  loadError = false,
  submitting = false,
  saveError = null,
  onSubmit,
}: EditAvatarDialogProps) {
  const { t } = useLingui()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-[520px] flex-col gap-spacing-16 overflow-hidden">
        <div className="flex items-start justify-between gap-spacing-12">
          <DialogTitle>{t`Edit profile picture`}</DialogTitle>
          <DialogCloseButton className="shrink-0" />
        </div>
        {loading ? (
          <p className="text-type-body-m text-text-secondary" aria-busy="true">
            {t`Loading…`}
          </p>
        ) : loadError || !options ? (
          <p role="alert" className="text-type-body-m text-status-incorrect">
            {t`Error loading avatar options`}
          </p>
        ) : (
          open && (
            <EditAvatarForm
              key={options.id}
              options={options}
              userName={userName}
              currentAvatarUrl={currentAvatarUrl}
              submitting={submitting}
              saveError={saveError}
              onCancel={() => onOpenChange(false)}
              onSubmit={onSubmit}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  )
}

function EditAvatarForm({
  options,
  userName,
  currentAvatarUrl,
  submitting,
  saveError,
  onCancel,
  onSubmit,
}: {
  options: SelfAvatarOptions
  userName: string
  currentAvatarUrl: string | null
  submitting: boolean
  saveError: string | null
  onCancel: () => void
  onSubmit: (values: EditAvatarValues) => void
}) {
  const { t } = useLingui()
  const [avatarType, setAvatarType] = useState<AvatarType | null>(
    options.avatarType,
  )
  const [avatarData, setAvatarData] = useState<OpenPeepsAvatarData>(
    () =>
      sanitizeOpenPeepsData(options.avatarData) ??
      (options.avatarType === 'OpenPeeps'
        ? {}
        : generateRandomOpenPeepsAvatar()),
  )

  const previewUrl =
    avatarType === null
      ? currentAvatarUrl
      : avatarType === 'OpenPeeps'
        ? null
        : (options.previews[avatarType] ?? null)

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-spacing-16"
      onSubmit={(event) => {
        event.preventDefault()
        if (!avatarType) return
        onSubmit({
          avatarType,
          avatarData: avatarType === 'OpenPeeps' ? avatarData : null,
        })
      }}
    >
      <div className="-mx-spacing-24 flex flex-col gap-spacing-20 overflow-y-auto overscroll-contain px-spacing-24">
        <Tabs
          value={avatarType}
          onValueChange={(value) => setAvatarType(value as AvatarType)}
        >
          <TabsList className="overflow-x-auto">
            {AVATAR_TYPES.map((type) => {
              const enabled =
                type === 'OpenPeeps' ||
                (options.availableAvatarTypes.includes(type) &&
                  Boolean(options.previews[type]))
              return (
                <TabsTab
                  key={type}
                  value={type}
                  disabled={!enabled}
                  className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                >
                  {type}
                </TabsTab>
              )
            })}
          </TabsList>
        </Tabs>

        <div className="flex justify-center py-spacing-8">
          <UserAvatar
            size={100}
            user={{
              name: userName,
              avatarType,
              avatarData:
                avatarType === 'OpenPeeps' ? JSON.stringify(avatarData) : null,
              avatarUrl: previewUrl,
            }}
          />
        </div>

        {avatarType === 'OpenPeeps' && (
          <AvatarSelector
            avatarData={avatarData}
            onChange={setAvatarData}
            onShuffle={() => setAvatarData(generateRandomOpenPeepsAvatar())}
          />
        )}

        {saveError && (
          <p role="alert" className="text-type-body-s text-status-incorrect">
            {saveError}
          </p>
        )}
      </div>

      <div className="flex justify-end gap-spacing-8 border-t border-border-subtle pt-spacing-16">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button type="submit" disabled={submitting || !avatarType}>
          {t`Submit`}
        </Button>
      </div>
    </form>
  )
}
