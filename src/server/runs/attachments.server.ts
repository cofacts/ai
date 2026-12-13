/**
 * Attachments of messages that wait in the pending queue.
 *
 * A message sent while a run goes can't carry base64 through Redis (and ADK's
 * injected event copies parts verbatim, skipping SaveFilesAsArtifactsPlugin),
 * so its files are saved as session artifacts first and the queue holds
 * `fileData` references, the same parts the plugin would have produced.
 *
 * Any `fileData` the browser sends (a withdrawn message sent again) is checked
 * against ADK's artifact store for this user's session, so nobody can make the
 * verifier read another user's `gs://` object with the service account.
 *
 * See docs/decisions/20261215-pending-messages.md.
 */
import { randomUUID } from 'node:crypto'
import type { AdkAccess } from './adk.server'
import type { StartRequest } from '@/lib/runsApi'
import { UPLOAD_FILENAME_PREFIX } from '@/lib/adk'

type Message = StartRequest['newMessage']
type Part = NonNullable<Message['parts']>[number]

/** A `fileData` part the browser sent isn't one of this session's artifacts. */
export class InvalidAttachment extends Error {}

/** Schemes ADK's SaveFilesAsArtifactsPlugin passes to the model as `fileData`. */
const MODEL_ACCESSIBLE = new Set(['gs:', 'https:', 'http:'])

export function isModelAccessibleUri(uri: string) {
  try {
    return MODEL_ACCESSIBLE.has(new URL(uri).protocol)
  } catch {
    return false
  }
}

export const hasInlineData = (message: Message) =>
  !!message.parts?.some((p) => p.inlineData)

/**
 * Saves each `inlineData` part as an artifact of the session and swaps it for
 * what SaveFilesAsArtifactsPlugin would have put there: the
 * `[Uploaded Artifact: "<name>"]` text, then a `fileData` reference. A file
 * whose canonical URI the model can't be given (local development: ADK's
 * in-memory artifact service) stays inline, bytes and all; it is saved again
 * if a run starts with it.
 */
export async function uploadInlineParts(
  adk: AdkAccess,
  userId: string,
  sessionId: string,
  message: Message,
): Promise<Message> {
  const parts: Array<Part> = []
  for (const part of message.parts ?? []) {
    const inline = part.inlineData
    if (!inline) {
      parts.push(part)
      continue
    }
    // Always under the upload prefix, so a crafted name can't write a new
    // version of one of the agents' own artifacts (e.g. resolved pages).
    const given = inline.displayName || randomUUID()
    const name = given.startsWith(UPLOAD_FILENAME_PREFIX)
      ? given
      : `${UPLOAD_FILENAME_PREFIX}${given}`
    const saved = await adk.saveArtifact({
      userId,
      sessionId,
      filename: name,
      part: { inlineData: { ...inline, displayName: name } },
    })
    if (!isModelAccessibleUri(saved.canonicalUri)) {
      parts.push(part)
      continue
    }
    parts.push(
      { text: `[Uploaded Artifact: "${name}"]` },
      {
        fileData: {
          fileUri: saved.canonicalUri,
          mimeType: inline.mimeType,
          displayName: name,
        },
      },
    )
  }
  return { ...message, parts }
}

/**
 * Throws InvalidAttachment unless every `fileData` part names an artifact
 * version of this user's session: its URI ends in `<filename>/<version>`, and
 * ADK, asked for that version in this user's session, reports exactly this
 * canonical URI. (Where GCS keeps a file is `<bucket>/<app>/<user>/<session>/
 * <filename>/<version>`, but the BFF needn't know the bucket: ADK looks the
 * version up under the session, and it is this session's, or it isn't there.)
 */
export async function assertOwnFileData(
  adk: AdkAccess,
  userId: string,
  sessionId: string,
  message: Message,
) {
  for (const part of message.parts ?? []) {
    if (!part.fileData) continue
    const { fileUri, displayName } = part.fileData
    if (typeof fileUri !== 'string' || !fileUri) {
      throw new InvalidAttachment('fileData without fileUri')
    }
    const tail = /^(.+)\/(\d{1,9})$/.exec(fileUri)
    if (!tail) throw new InvalidAttachment('malformed fileUri')
    const head = tail[1] as string
    const versionText = tail[2] as string
    const version = Number(versionText)
    // The name is what follows the session in the URI. The displayName is
    // what the browser calls it (and what the upload used); fall back to the
    // last path segment for a name without slashes.
    const names = new Set<string>()
    if (displayName && head.endsWith(`/${displayName}`)) names.add(displayName)
    names.add(head.slice(head.lastIndexOf('/') + 1))
    let ok = false
    for (const filename of names) {
      const found = await adk.artifactVersion({
        userId,
        sessionId,
        filename,
        version,
      })
      if (found?.canonicalUri === fileUri) {
        ok = true
        break
      }
    }
    if (!ok) throw new InvalidAttachment("fileUri is not this session's")
  }
}
