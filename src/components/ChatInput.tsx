import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import type { AdkPart } from '@/lib/adk'
import type { Attachment } from '@/lib/runsApi'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { stripUploadPrefix } from '@/lib/adk'
import { isUploadedRef } from '@/lib/runsApi'

// Map of draft messages by sessionId
const drafts = new Map<string, string>()

// Files Gemini can ingest. Attachments are uploaded inline (base64) and the
// backend's SaveFilesAsArtifactsPlugin moves them to the artifact store, so we
// accept the broad set of types Gemini supports rather than just images/PDF.
const ACCEPT = 'image/*,application/pdf,audio/*,video/*,text/plain'

/** A sent message being edited in the input. */
export interface EditingMessage {
  eventId: string
  text: string
  /** The message's files (`fileData` parts), shown read-only: an edit keeps them. */
  attachments: Array<AdkPart>
}

interface ChatInputProps {
  /** May resolve to false when the message wasn't sent; the draft comes back. */
  onSend: (text: string, files: Array<Attachment>) => void | Promise<boolean>
  onStop?: () => void
  isStreaming?: boolean
  disabled?: boolean
  placeholder?: string
  sessionId?: string
  /**
   * Edit mode: the input holds this message's text, its files show as fixed
   * chips, and sending asks for confirmation, then calls `onConfirmEdit`.
   * The input works while a reply streams: the edit stops it.
   */
  editing?: EditingMessage | null
  onCancelEdit?: () => void
  /** Resolves to false when nothing was sent; the edit then stays open. */
  onConfirmEdit?: (text: string) => Promise<boolean>
  /**
   * A message taken back from the queue, to put into the input: its text
   * goes before what is already typed, separated by a blank line, and its
   * files join the attached ones. Each new `nonce` is one insertion.
   */
  prefill?: {
    text: string
    attachments?: Array<Attachment>
    nonce: number
  } | null
  /**
   * ArrowUp in an empty input takes the last waiting message back (the
   * parent answers with `prefill`). Unset when nothing waits.
   */
  onRecallPending?: () => void
}

export function ChatInput({
  onSend,
  onStop,
  isStreaming,
  disabled,
  placeholder = '詢問後續問題或要求修改...',
  sessionId = '', // ChatInput without sessionId will connect to empty sessionId
  editing = null,
  onCancelEdit,
  onConfirmEdit,
  prefill = null,
  onRecallPending,
}: ChatInputProps) {
  const [value, setValue] = useState(() => drafts.get(sessionId) ?? '')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submittingEdit, setSubmittingEdit] = useState(false)
  // The draft (text and files) put aside while a message is edited.
  const stashed = useRef<{ value: string; files: Array<Attachment> } | null>(
    null,
  )
  const editId = editing?.eventId ?? null
  const [files, setFiles] = useState<Array<Attachment>>([])
  const [isDragging, setIsDragging] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pasteCounter = useRef(0)

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`
  }, [value])

  // Entering edit mode loads the message; leaving it (cancel, or sent)
  // puts the earlier draft back.
  const draftRef = useRef({ value, files })
  draftRef.current = { value, files }
  useEffect(() => {
    if (editId === null) return
    stashed.current = draftRef.current
    setValue(editing?.text ?? '')
    setFiles([])
    textareaRef.current?.focus()
    return () => {
      const draft = stashed.current
      stashed.current = null
      setConfirmOpen(false)
      setSubmittingEdit(false)
      if (draft) {
        setValue(draft.value)
        setFiles(draft.files)
      }
    }
    // Only a different message restarts the edit; its text is read once.
  }, [editId])

  // A message taken back from the queue joins the draft.
  const lastPrefill = useRef(prefill?.nonce ?? 0)
  useEffect(() => {
    if (!prefill || prefill.nonce === lastPrefill.current) return
    lastPrefill.current = prefill.nonce
    if (editId !== null) return
    if (prefill.text) {
      setValue((prev) => {
        const next = prev.trim() ? `${prefill.text}\n\n${prev}` : prefill.text
        drafts.set(sessionId, next)
        return next
      })
    }
    const back = prefill.attachments ?? []
    if (back.length > 0) setFiles((prev) => [...prev, ...back])
    textareaRef.current?.focus()
  }, [prefill, editId, sessionId])

  const handleChange = useCallback(
    (newValue: string) => {
      setValue(newValue)
      // An edited message isn't the draft.
      if (editId !== null) return
      if (newValue) drafts.set(sessionId, newValue)
      else drafts.delete(sessionId)
    },
    [sessionId, editId],
  )

  const handleFilesPicked = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      // Materialize into a plain array synchronously: e.target.files is a live
      // FileList that e.target.value = '' empties, and the setFiles updater runs
      // later (during render), so reading it inside the updater would lose the
      // selection.
      const picked = e.target.files ? Array.from(e.target.files) : []
      // Reset so picking the same file again re-fires onChange.
      e.target.value = ''
      if (picked.length > 0) {
        setFiles((prev) => [...prev, ...picked])
      }
    },
    [],
  )

  /**
   * Files can't be added now: the input is disabled, or a message is being
   * edited (an edit keeps its files). While a reply streams they can: they
   * are uploaded and wait with the message.
   */
  const locked = !!disabled || !!editing

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      // No files can be added now: leave the paste alone.
      if (locked) return
      const imageFiles: Array<File> = []
      for (const item of Array.from(e.clipboardData.items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            pasteCounter.current += 1
            const ext = file.type.split('/')[1] || 'png'
            imageFiles.push(
              new File([file], `Pasted image ${pasteCounter.current}.${ext}`, {
                type: file.type,
              }),
            )
          }
        }
      }
      if (imageFiles.length > 0) {
        setFiles((prev) => [...prev, ...imageFiles])
        e.preventDefault()
      }
    },
    [locked],
  )

  const removeFile = useCallback((index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      if (locked) return
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(true)
    },
    [locked],
  )

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    const related = e.relatedTarget
    if (
      !(related instanceof Node) ||
      !(e.currentTarget as Element).contains(related)
    ) {
      setIsDragging(false)
    }
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(false)
      if (locked) return
      const dropped = Array.from(e.dataTransfer.files)
      if (dropped.length > 0) setFiles((prev) => [...prev, ...dropped])
    },
    [locked],
  )

  useBlocker({
    shouldBlockFn: () => false,
    // A background run goes on after the page closes, so only an unsent
    // draft is worth a warning.
    enableBeforeUnload: () => !!value.trim() || files.length > 0,
  })

  // While a reply streams, a message can be sent too: it waits for the reply
  // to take it in.
  const canSend = editing
    ? !!value.trim() && !submittingEdit
    : !!value.trim() || files.length > 0
  /** The button stops the reply when there is nothing to send. */
  const stopMode = !!isStreaming && !editing && !canSend

  const confirmEdit = useCallback(() => {
    setConfirmOpen(false)
    if (!onConfirmEdit || !value.trim()) return
    setSubmittingEdit(true)
    // On success the parent closes the edit (and the cleanup above resets);
    // otherwise the edit stays, text intact.
    void onConfirmEdit(value.trim()).then((ok) => {
      if (!ok) setSubmittingEdit(false)
    })
  }, [onConfirmEdit, value])

  const handleSubmit = useCallback(() => {
    if (editing) {
      if (value.trim() && !disabled && !submittingEdit) setConfirmOpen(true)
      return
    }
    if (!canSend || disabled) return
    drafts.delete(sessionId)
    const text = value.trim()
    const sentFiles = files
    const sent = onSend(text, sentFiles)
    setValue('')
    setFiles([])
    if (sent instanceof Promise) {
      void sent.then((ok) => {
        if (ok) return
        // Don't overwrite what was typed meanwhile.
        setValue((prev) => (prev ? prev : text))
        setFiles((prev) => (prev.length ? prev : sentFiles))
        if (text) drafts.set(sessionId, text)
      })
    }
  }, [
    canSend,
    value,
    files,
    disabled,
    onSend,
    sessionId,
    editing,
    submittingEdit,
  ])

  return (
    <div className="px-spacing-12 md:px-spacing-16 pb-spacing-12 md:pb-spacing-16 pt-spacing-8 bg-surface-base shrink-0 z-10">
      {editing && (
        <div className="flex items-center gap-spacing-8 mb-spacing-8 px-spacing-12 py-spacing-4 rounded-radius-10 bg-surface-raised border border-border-subtle text-type-body-s text-text-primary">
          <MaterialIcon name="edit" size={24} />
          <span role="status">正在編輯先前的訊息</span>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={onCancelEdit}
            disabled={submittingEdit}
          >
            取消
          </Button>
        </div>
      )}
      <div
        className={`relative rounded-radius-10 shadow-btn-shadow border bg-surface-base focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-border-strong transition-all ${isDragging && !locked ? 'border-border-accent' : 'border-border-subtle'}`}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging && !locked && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-spacing-4 rounded-radius-10 bg-surface-base pointer-events-none">
            <MaterialIcon
              name="upload_file"
              size={24}
              className="text-text-primary"
            />
            <span className="text-type-body-s text-text-primary">
              放開以附加檔案
            </span>
          </div>
        )}
        {/* Row 1: text input */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (
              e.key === 'ArrowUp' &&
              !editing &&
              onRecallPending &&
              !value &&
              e.currentTarget.selectionStart === 0 &&
              e.currentTarget.selectionEnd === 0
            ) {
              e.preventDefault()
              onRecallPending()
              return
            }
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              handleSubmit()
            }
          }}
          disabled={!!disabled}
          className="w-full bg-transparent border-none px-spacing-12 py-spacing-8 min-h-[40px] max-h-[128px] resize-none text-type-body-s rounded-radius-10 focus-visible:[box-shadow:none] focus-visible:outline-none"
          placeholder={placeholder}
        />

        {/* Row 2: upload button · attached-file pills · send button */}
        <div className="flex items-center gap-spacing-8 px-spacing-8 pb-spacing-8">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={handleFilesPicked}
          />
          {/* An edit keeps the message's files: nothing to add. */}
          {!editing && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={locked}
              title="附加檔案"
              className="shrink-0 p-[6px] text-text-tertiary rounded-radius-10 hover:bg-surface-raised transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <MaterialIcon name="attach_file" size={24} />
            </button>
          )}

          <div className="flex flex-1 flex-wrap items-center gap-[6px] min-w-0">
            {editing?.attachments.map((part, i) => {
              const file = part.fileData
              const name = file?.displayName
                ? stripUploadPrefix(file.displayName)
                : (file?.fileUri?.split('/').pop() ?? '附件')
              return (
                <span
                  key={`${name}-${i}`}
                  title={name}
                  className="inline-flex items-center gap-spacing-4 max-w-[12rem] rounded-full bg-surface-raised border border-border-subtle px-spacing-8 py-spacing-2 text-type-caption text-text-primary"
                >
                  <MaterialIcon name="attach_file" size={24} />
                  <span className="truncate">{name}</span>
                </span>
              )
            })}
            {files.map((file, i) => {
              const name = isUploadedRef(file)
                ? stripUploadPrefix(file.name)
                : file.name
              return (
                <span
                  key={`${name}-${i}`}
                  title={name}
                  className="inline-flex items-center gap-spacing-4 max-w-[12rem] rounded-full bg-surface-raised border border-border-subtle pl-spacing-8 pr-spacing-4 py-spacing-2 text-type-caption text-text-primary"
                >
                  <span className="truncate">{name}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    aria-label={`移除 ${name}`}
                    className="shrink-0 flex items-center justify-center rounded-full hover:bg-surface-selected transition-colors"
                  >
                    <MaterialIcon name="close" size={24} />
                  </button>
                </span>
              )
            })}
          </div>

          <button
            onClick={stopMode ? onStop : handleSubmit}
            aria-label={
              editing
                ? '送出修改'
                : stopMode
                  ? '停止'
                  : isStreaming
                    ? '送出'
                    : undefined
            }
            disabled={(!stopMode && !canSend) || disabled}
            className="shrink-0 p-[6px] bg-surface-accent text-text-on-accent rounded-radius-10 hover:bg-surface-accent-subtle transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MaterialIcon name={stopMode ? 'stop' : 'send'} size={24} />
          </button>
        </div>
      </div>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogTitle>退回到這則訊息之前？</DialogTitle>
          <DialogDescription>
            這則訊息之後的對話會被捨棄，並從修改後的訊息重新進行。
          </DialogDescription>
          <div className="flex justify-end gap-spacing-8">
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              取消
            </Button>
            <Button onClick={confirmEdit}>確定</Button>
          </div>
        </DialogContent>
      </Dialog>
      <div className="text-center mt-spacing-8">
        <span className="text-[10px] text-text-tertiary">
          AI 可能會犯錯，請務必查核事實。
        </span>
      </div>
    </div>
  )
}
