import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

// Map of draft messages by sessionId
const drafts = new Map<string, string>()

// Files Gemini can ingest. Attachments are uploaded inline (base64) and the
// backend's SaveFilesAsArtifactsPlugin moves them to the artifact store, so we
// accept the broad set of types Gemini supports rather than just images/PDF.
const ACCEPT = 'image/*,application/pdf,audio/*,video/*,text/plain'

interface ChatInputProps {
  /** May resolve to false when the message wasn't sent; the draft comes back. */
  onSend: (text: string, files: Array<File>) => void | Promise<boolean>
  onStop?: () => void
  isStreaming?: boolean
  /** Stop was pressed and the run hasn't ended yet: the button waits. */
  isStopping?: boolean
  /**
   * Text of a question stopped before it was stored: put back in the box
   * (ahead of anything typed since), once per `id`.
   */
  restoredDraft?: { text: string; id: number } | null
  disabled?: boolean
  placeholder?: string
  sessionId?: string
}

export function ChatInput({
  onSend,
  onStop,
  isStreaming,
  isStopping,
  restoredDraft,
  disabled,
  placeholder = '詢問後續問題或要求修改...',
  sessionId = '', // ChatInput without sessionId will connect to empty sessionId
}: ChatInputProps) {
  const [value, setValue] = useState(() => drafts.get(sessionId) ?? '')
  const [files, setFiles] = useState<Array<File>>([])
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

  const restoredId = useRef(restoredDraft?.id)
  useEffect(() => {
    if (!restoredDraft || restoredDraft.id === restoredId.current) return
    restoredId.current = restoredDraft.id
    setValue((typed) => {
      const next = typed.trim()
        ? `${restoredDraft.text}\n${typed}`
        : restoredDraft.text
      drafts.set(sessionId, next)
      return next
    })
    textareaRef.current?.focus()
  }, [restoredDraft, sessionId])

  const handleChange = useCallback(
    (newValue: string) => {
      setValue(newValue)
      if (newValue) drafts.set(sessionId, newValue)
      else drafts.delete(sessionId)
    },
    [sessionId],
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

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
    [],
  )

  const removeFile = useCallback((index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      if (disabled || isStreaming) return
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(true)
    },
    [disabled, isStreaming],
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
      if (disabled || isStreaming) return
      const dropped = Array.from(e.dataTransfer.files)
      if (dropped.length > 0) setFiles((prev) => [...prev, ...dropped])
    },
    [disabled, isStreaming],
  )

  useBlocker({
    shouldBlockFn: () => false,
    // A background run goes on after the page closes, so only an unsent
    // draft is worth a warning.
    enableBeforeUnload: () => !!value.trim() || files.length > 0,
  })

  const canSend = !!value.trim() || files.length > 0

  const handleSubmit = useCallback(() => {
    if ((!value.trim() && files.length === 0) || disabled) return
    drafts.delete(sessionId)
    const text = value.trim()
    const sent = onSend(text, files)
    setValue('')
    setFiles([])
    if (sent instanceof Promise) {
      void sent.then((ok) => {
        if (ok) return
        setValue(text)
        setFiles(files)
        if (text) drafts.set(sessionId, text)
      })
    }
  }, [value, files, disabled, onSend, sessionId])

  return (
    <div className="px-spacing-12 md:px-spacing-16 pb-spacing-12 md:pb-spacing-16 pt-spacing-8 bg-surface-base shrink-0 z-10">
      <div
        className={`relative rounded-radius-10 shadow-btn-shadow border bg-surface-base focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-border-strong transition-all ${isDragging && !disabled && !isStreaming ? 'border-border-accent' : 'border-border-subtle'}`}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging && !disabled && !isStreaming && (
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
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              handleSubmit()
            }
          }}
          disabled={disabled || isStreaming}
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || isStreaming}
            title="附加檔案"
            className="shrink-0 p-[6px] text-text-tertiary rounded-radius-10 hover:bg-surface-raised transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MaterialIcon name="attach_file" size={24} />
          </button>

          <div className="flex flex-1 flex-wrap items-center gap-[6px] min-w-0">
            {files.map((file, i) => (
              <span
                key={`${file.name}-${i}`}
                title={file.name}
                className="inline-flex items-center gap-spacing-4 max-w-[12rem] rounded-full bg-surface-raised border border-border-subtle pl-spacing-8 pr-spacing-4 py-spacing-2 text-type-caption text-text-primary"
              >
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => removeFile(i)}
                  aria-label={`移除 ${file.name}`}
                  className="shrink-0 flex items-center justify-center rounded-full hover:bg-surface-selected transition-colors"
                >
                  <MaterialIcon name="close" size={24} />
                </button>
              </span>
            ))}
          </div>

          <button
            onClick={isStreaming ? onStop : handleSubmit}
            disabled={(!isStreaming && !canSend) || disabled || isStopping}
            aria-busy={isStopping || undefined}
            className={`${isStopping ? 'animate-pulse ' : ''}shrink-0 p-[6px] bg-surface-accent text-text-on-accent rounded-radius-10 hover:bg-surface-accent-subtle transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <MaterialIcon name={isStreaming ? 'stop' : 'send'} size={24} />
          </button>
        </div>
      </div>
      <div className="text-center mt-spacing-8">
        <span className="text-[10px] text-text-tertiary">
          AI 可能會犯錯，請務必查核事實。
        </span>
      </div>
    </div>
  )
}
