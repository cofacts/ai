import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button } from '@/components/ui/button'

/**
 * 分享 and 檢舉 for the message itself, under 原始訊息 (rumors-site CreateReplyRequestForm's
 * 分享 and ⋮ → 檢舉). Not in Penpot: kept so the new site loses nothing; the designer decides
 * where they go (cofacts/ai#209).
 */
export function ArticleActions({
  onShare,
  onReport,
  statusMessage,
}: {
  onShare: () => void
  /** Left out when the viewer can't report the message: logged out, or their own. */
  onReport?: () => void
  /** The result of 分享 (「已複製連結」…), announced to screen readers. */
  statusMessage?: string | null
}) {
  return (
    <div className="flex flex-col gap-spacing-4">
      <div className="flex flex-wrap gap-spacing-8">
        <Button variant="outline" iconStart="share" onClick={onShare}>
          分享
        </Button>
        {onReport && (
          <Button
            variant="outline"
            className="px-spacing-12"
            onClick={onReport}
          >
            <MaterialIcon name="flag_2" />
            檢舉這則訊息
          </Button>
        )}
      </div>
      <p role="status" className="text-type-caption text-text-secondary">
        {statusMessage}
      </p>
    </div>
  )
}
