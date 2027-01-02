import { Toast as ToastPrimitive } from '@base-ui/react/toast'
import { useLingui } from '@lingui/react/macro'

import type { MaterialSymbol } from '@/components/icons/material-symbols'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Shows toasts from anywhere in the browser, also outside React: `toast.add({ type, title })`.
 * The root route's `<Toaster />` renders them. Don't call it while rendering on the server.
 */
const toast = ToastPrimitive.createToastManager()

function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />
}

function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />
}

/**
 * Bottom right, full width on mobile. Above dialogs and popovers (z-50). It has no focus ring: its
 * own box is 0px high, so the ring would be a bar under the cards. F6 focuses it, which spreads the
 * stack out, and the next Tab puts the ring on a card.
 */
function ToastViewport({
  className,
  onKeyDown,
  ...props
}: ToastPrimitive.Viewport.Props) {
  const { t } = useLingui()
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      aria-label={t`Notifications`}
      className={cn(
        'pointer-events-none fixed inset-x-spacing-16 bottom-spacing-16 z-60 mx-auto w-auto max-w-sm outline-none [box-shadow:none] sm:left-auto sm:mx-0 sm:w-full',
        className,
      )}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        // Esc in a toast closes that toast only. An open dialog or popover listens for Esc on the
        // document and would close too.
        if (event.key === 'Escape') event.stopPropagation()
      }}
      {...props}
    />
  )
}

/**
 * One card of the stack. The look is the floating panels' (Popover, Select popup) with Dialog's
 * radius. The rest is shadcn's stacking: older toasts peek out behind the newest one and spread
 * out on hover or focus, and a swipe moves the card. Under reduced motion it only fades.
 */
function Toast({ className, ...props }: ToastPrimitive.Root.Props) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        'pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-radius-10 border border-border-control bg-surface-base text-text-primary shadow-btn-shadow will-change-transform select-none',
        '[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]',
        'h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_500ms_cubic-bezier(0.22,1,0.36,1),opacity_500ms,height_150ms] motion-reduce:[transition:opacity_150ms]',
        // Fills the gap between two cards, so the stack stays open while the pointer crosses it.
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        'data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]',
        'data-limited:opacity-0 motion-reduce:data-starting-style:opacity-0 motion-reduce:data-ending-style:opacity-0 motion-safe:data-starting-style:[transform:translateY(150%)]',
        'motion-safe:[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(150%)]',
        // Base UI's default swipe directions: down and right.
        'data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]',
        'data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]',
        'data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]',
        'data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]',
        className,
      )}
      {...props}
    />
  )
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        'flex h-full items-center gap-spacing-12 overflow-hidden p-spacing-16 transition-opacity duration-250 data-behind:opacity-0 data-expanded:opacity-100',
        className,
      )}
      {...props}
    />
  )
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn('text-type-body-m wrap-anywhere', className)}
      {...props}
    />
  )
}

function ToastDescription({
  className,
  ...props
}: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn(
        'text-type-body-s wrap-anywhere text-text-secondary',
        className,
      )}
      {...props}
    />
  )
}

/** Renders only when the toast has `actionProps` with `children`. */
function ToastAction({ className, ...props }: ToastPrimitive.Action.Props) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        className,
      )}
      {...props}
    />
  )
}

function ToastClose({ className, ...props }: ToastPrimitive.Close.Props) {
  const { t } = useLingui()
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label={t`Close`}
      className={cn(
        "relative inline-flex size-[28px] shrink-0 items-center justify-center rounded-radius-5 text-icon-muted after:absolute after:-inset-spacing-8 after:content-[''] hover:bg-surface-raised hover:text-icon-default",
        className,
      )}
      {...props}
    >
      <MaterialIcon name="close" />
    </ToastPrimitive.Close>
  )
}

const TOAST_ICONS: Partial<
  Record<string, { name: MaterialSymbol; className?: string }>
> = {
  success: { name: 'check_circle' },
  info: { name: 'info' },
  warning: { name: 'warning' },
  error: { name: 'error', className: 'text-status-incorrect' },
  loading: { name: 'progress_activity', className: 'motion-safe:animate-spin' },
}

/** The icon is decorative (R1): the toast's text has to say what happened. */
function ToastIcon({ type }: { type: string | undefined }) {
  const icon = type ? TOAST_ICONS[type] : undefined
  if (!icon) return null
  return (
    <MaterialIcon
      name={icon.name}
      className={cn('shrink-0 text-icon-default', icon.className)}
    />
  )
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager()
  return toasts.map((item) => (
    <Toast key={item.id} toast={item}>
      <ToastContent>
        <ToastIcon type={item.type} />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The title names the toast, so a toast with only a description (what `toast.promise`
              makes of a string) shows it as the title. */}
          <ToastTitle>{item.title ?? item.description}</ToastTitle>
          {item.title && <ToastDescription />}
        </div>
        <ToastAction />
        <ToastClose />
      </ToastContent>
    </Toast>
  ))
}

/** Renders the toasts of `toastManager` (by default `toast`). The root route has the app's one. */
function Toaster({
  children,
  toastManager = toast,
  ...props
}: Partial<ToastPrimitive.Provider.Props>) {
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}

const createToastManager = ToastPrimitive.createToastManager
const useToastManager = ToastPrimitive.useToastManager

export {
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastIcon,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  Toaster,
  createToastManager,
  toast,
  useToastManager,
}
