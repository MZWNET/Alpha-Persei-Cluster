import { isDisplayOnlyItem } from '../api/inventory'
import { itemById, refreshDraftAttachment } from '../data/itemCatalog'

export interface MailDraftAttachment {
  id: number
  name: string
  rare: number
  icon_file: string
  quality_frame: string
  count: number
  selected?: boolean
}

const mailDraftKey = 'gm_mail_draft_attachments'

export function loadMailDraft(): MailDraftAttachment[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(mailDraftKey)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const filtered = parsed
      .filter(
        (it): it is MailDraftAttachment =>
          it !== null &&
          typeof it === 'object' &&
          typeof (it as MailDraftAttachment).id === 'number' &&
          typeof (it as MailDraftAttachment).count === 'number',
      )
      .map(refreshDraftAttachment<MailDraftAttachment>)
      .filter(it => !isDisplayOnlyItem(it.id, itemById.get(it.id)?.type, it.name))
    if (filtered.length !== parsed.length) saveMailDraft(filtered)
    return filtered
  } catch {
    return []
  }
}

export function saveMailDraft(draft: MailDraftAttachment[]): boolean {
  if (typeof window === 'undefined') return false
  try {
    localStorage.setItem(mailDraftKey, JSON.stringify(draft))
    return true
  } catch (e) {
    console.error('保存附件草稿失败:', e)
    return false
  }
}

export function addToMailDraft(item: MailDraftAttachment): boolean {
  if (typeof window === 'undefined') return false
  try {
    const draft = loadMailDraft()
    const existing = draft.find(it => it.id === item.id)
    if (existing) {
      existing.count = (Number(existing.count) || 0) + item.count
      existing.selected = true
    } else {
      draft.push({ ...item, selected: true })
    }
    if (!saveMailDraft(draft)) return false
    window.dispatchEvent(new Event('mail-draft-updated'))
    window.dispatchEvent(new Event('storage'))
    return true
  } catch (e) {
    console.error('快捷追加邮件附件失败:', e)
    return false
  }
}
