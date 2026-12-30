import { useId, useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { MAX_BIO_LENGTH, MAX_KEY_LENGTH } from '../-user.limits'
import { DialogCloseButton } from '@/components/DialogCloseButton'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export type EditProfileValues = {
  name: string
  slug: string
  bio: string
}

type EditProfileDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: {
    name: string | null
    slug: string | null
    bio: string | null
  }
  origin: string
  submitting?: boolean
  error?: string | null
  slugError?: string | null
  onSubmit: (values: EditProfileValues) => void
}

/**
 * Dialog for editing the current user's display name, profile slug and bio.
 * Form state lives inside a child component so it resets cleanly each time the dialog opens.
 */
export function EditProfileDialog({
  open,
  onOpenChange,
  user,
  origin,
  submitting = false,
  error = null,
  slugError = null,
  onSubmit,
}: EditProfileDialogProps) {
  const { t } = useLingui()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-[520px] flex-col gap-spacing-16 overflow-hidden">
        <div className="flex items-start justify-between gap-spacing-12">
          <DialogTitle>{t`Edit profile`}</DialogTitle>
          <DialogCloseButton className="shrink-0" />
        </div>
        {open && (
          <EditProfileForm
            user={user}
            origin={origin}
            submitting={submitting}
            error={error}
            slugError={slugError}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EditProfileForm({
  user,
  origin,
  submitting,
  error,
  slugError,
  onCancel,
  onSubmit,
}: {
  user: EditProfileDialogProps['user']
  origin: string
  submitting: boolean
  error: string | null
  slugError: string | null
  onCancel: () => void
  onSubmit: (values: EditProfileValues) => void
}) {
  const { t } = useLingui()
  const [name, setName] = useState(user.name ?? '')
  const [slug, setSlug] = useState(user.slug ?? '')
  const [bio, setBio] = useState(user.bio ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [bioError, setBioError] = useState<string | null>(null)

  const nameRef = useRef<HTMLInputElement>(null)
  const bioRef = useRef<HTMLTextAreaElement>(null)

  const nameId = useId()
  const nameErrorId = useId()
  const slugId = useId()
  const slugHintId = useId()
  const slugErrorId = useId()
  const bioId = useId()
  const bioErrorId = useId()

  const slugPlaceholder = t`Username`
  const profileURL = `${origin}/user/${slug ? encodeURI(slug) : `[${slugPlaceholder}]`}`

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-spacing-16"
      onSubmit={(event) => {
        event.preventDefault()
        // `required` accepts a name of only spaces.
        const blankName = !name.trim()
        // rumors-api ignores an empty bio and still reports success, so stop here instead.
        const blankBio = !bio.trim()
        const clearedBio = blankBio && Boolean(user.bio?.trim())
        setNameError(blankName ? t`Display name cannot be blank.` : null)
        setBioError(
          clearedBio
            ? t`Clearing your bio is not supported yet. Please enter some text.`
            : null,
        )
        if (blankName) return nameRef.current?.focus()
        if (clearedBio) return bioRef.current?.focus()
        // Only spaces where there was no bio: nothing to save.
        onSubmit({ name, slug, bio: blankBio ? (user.bio ?? '') : bio })
      }}
    >
      <div className="-mx-spacing-24 flex flex-col gap-spacing-16 overflow-y-auto overscroll-contain px-spacing-24">
        <Field>
          <Label htmlFor={nameId}>{t`Display name`}</Label>
          <Input
            ref={nameRef}
            id={nameId}
            name="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setNameError(null)
            }}
            maxLength={MAX_KEY_LENGTH}
            required
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? nameErrorId : undefined}
          />
          <FieldError id={nameErrorId}>{nameError}</FieldError>
        </Field>

        <Field>
          <Label htmlFor={slugId}>{t`Username`}</Label>
          <Input
            id={slugId}
            name="slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            maxLength={MAX_KEY_LENGTH}
            aria-invalid={slugError ? true : undefined}
            aria-describedby={
              slugError ? `${slugHintId} ${slugErrorId}` : slugHintId
            }
          />
          <p
            id={slugHintId}
            className="text-type-body-s wrap-anywhere text-text-secondary"
          >
            {t`Your profile URL will become ${profileURL}`}
          </p>
          <FieldError id={slugErrorId}>{slugError}</FieldError>
        </Field>

        <Field>
          <Label htmlFor={bioId}>{t`Bio`}</Label>
          <Textarea
            ref={bioRef}
            id={bioId}
            name="bio"
            rows={3}
            value={bio}
            onChange={(event) => {
              setBio(event.target.value)
              setBioError(null)
            }}
            maxLength={MAX_BIO_LENGTH}
            aria-invalid={bioError ? true : undefined}
            aria-describedby={bioError ? bioErrorId : undefined}
          />
          <FieldError id={bioErrorId}>{bioError}</FieldError>
        </Field>

        {error && (
          <p role="alert" className="text-type-body-s text-status-incorrect">
            {error}
          </p>
        )}
      </div>

      <div className="flex justify-end gap-spacing-8 border-t border-border-subtle pt-spacing-16">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button type="submit" disabled={submitting}>
          {t`Submit`}
        </Button>
      </div>
    </form>
  )
}
