import type { DBMailRecord, GMMailRecord } from '../../api/mail'
import type { MailDraftAttachment } from '../../lib/mailDraft'
import type { MailDetailData } from './MailDetailDialog'
import { AlertCircle, Check, RefreshCw } from '@lucide/solid'
import { Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js'
import { isDisplayOnlyItem, isTrialSkinFilm } from '../../api/inventory'
import { fetchMailHistory, sendGMMail } from '../../api/mail'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { itemById } from '../../data/itemCatalog'
import { useElementSize } from '../../hooks/useElementSize'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { loadMailDraft, saveMailDraft } from '../../lib/mailDraft'
import { useServer } from '../../state/server'
import { Composer } from './Composer'
import { DraftList } from './DraftList'
import { MailDetailDialog } from './MailDetailDialog'
import { MailHistory } from './MailHistory'
import { validateBody, validateSender, validateTitle } from './validation'

interface ToastState {
  msg: string
  tone: 'success' | 'danger'
}

const defaultSender = '隐科组总务部'
const defaultTitle = '【隐科组】战备物资调配'
const defaultBody = '亲爱的管理员：\n隐科组已为您调度以下补给资产，请在有效期内查收，并用于前线作战指挥。'

function hasOpenDetailParam(): boolean {
  if (typeof window === 'undefined') return false
  return (
    new URLSearchParams(window.location.search).get('openDetail') === '1' ||
    window.location.hash.includes('openDetail=1')
  )
}

function demoDetailMail(): MailDetailData {
  return {
    id: 10001,
    title: '【隐科组】战备物资调度批复',
    sender: '隐科组总务部',
    content: '亲爱的管理员：\n隐科组已为您调度以下补给物资，请在有效期内查收，并用于前线作战指挥。\n祝作战顺利！',
    sent_at_str: '2026-09-16 11:30:00',
    attachments: [
      { id: 1, name: '移转之辉', number: 1000 },
      { id: 2, name: '精确探测凭证', number: 10 },
      { id: 4, name: '特供体力药剂', number: 5 },
    ],
    statusText: '已入库',
    statusColor: 'success',
    isFromAudit: true,
  }
}

export default function MailPanel() {
  const server = useServer()

  const { ref: leftCardRef, height: leftCardHeight } = useElementSize<HTMLDivElement>()

  const [sender, setSender] = createSignal(defaultSender)
  const [title, setTitle] = createSignal(defaultTitle)
  const [body, setBody] = createSignal(defaultBody)

  const [attachments, setAttachments] = createSignal<MailDraftAttachment[]>(loadMailDraft())

  const [isSubmitting, setIsSubmitting] = createSignal(false)
  const [loadingHistory, setLoadingHistory] = createSignal(false)
  const [gmHistory, setGmHistory] = createSignal<GMMailRecord[]>([])
  const [dbMails, setDbMails] = createSignal<DBMailRecord[]>([])
  const [detailOpen, setDetailOpen] = createSignal(hasOpenDetailParam())
  const [selectedMail] = createSignal<MailDetailData | null>(hasOpenDetailParam() ? demoDetailMail() : null)
  const [toast, setToast] = createSignal<ToastState | null>(null)

  // 监听窗口聚焦与草稿同步事件，跨面板无缝同步草稿
  onSettled(() => {
    const handleSync = () => {
      setAttachments(loadMailDraft())
    }
    window.addEventListener('focus', handleSync)
    window.addEventListener('storage', handleSync)
    window.addEventListener('mail-draft-updated', handleSync)
    return () => {
      window.removeEventListener('focus', handleSync)
      window.removeEventListener('storage', handleSync)
      window.removeEventListener('mail-draft-updated', handleSync)
    }
  })

  let historyRequestSeq = 0
  const loadHistoryFor = async (uid: number) => {
    const seq = ++historyRequestSeq
    setLoadingHistory(true)
    try {
      const res = await fetchMailHistory(uid)
      if (seq !== historyRequestSeq) return
      if (res.code === 0 && res.data) {
        setGmHistory(res.data.history || [])
        setDbMails(res.data.db_mails || [])
      }
    } catch (e) {
      console.error('加载邮件历史失败:', e)
    } finally {
      if (seq === historyRequestSeq) setLoadingHistory(false)
    }
  }

  const loadHistory = async () => {
    await loadHistoryFor(server.activeUid())
  }

  createEffect(
    () => server.activeUid(),
    uid => {
      void loadHistoryFor(uid)
    },
  )

  const senderError = createMemo(() => validateSender(sender()))
  const titleError = createMemo(() => validateTitle(title()))
  const bodyError = createMemo(() => validateBody(body()))
  const isFormValid = createMemo(() => !senderError() && !titleError() && !bodyError())

  const updateAttachments = (nextList: MailDraftAttachment[]) => {
    setAttachments(nextList)
    saveMailDraft(nextList)
  }

  const handleAddAttachment = (item: {
    id: number
    name: string
    rare: number
    icon_file: string
    quality_frame: string
    count: number
  }) => {
    const current = attachments()
    const existingIndex = current.findIndex(a => a.id === item.id)
    const existing = existingIndex >= 0 ? current[existingIndex] : undefined
    if (existing) {
      const copy = [...current]
      const copyIndex = copy.findIndex(a => a.id === item.id)
      if (copyIndex >= 0) {
        copy[copyIndex] = {
          ...existing,
          count: existing.count + item.count,
          selected: true,
        }
      }
      updateAttachments(copy)
    } else {
      updateAttachments([...current, { ...item, selected: true }])
    }
  }

  const handleCountChange = (id: number, delta: number) => {
    const next = attachments()
      .map(it => {
        if (it.id === id) {
          const newCount = it.count + delta
          return newCount > 0 ? { ...it, count: newCount } : null
        }
        return it
      })
      .filter((it): it is MailDraftAttachment => it !== null)
    updateAttachments(next)
  }

  const handleDirectCountInput = (id: number, val: string) => {
    const num = Number.parseInt(val, 10)
    if (Number.isNaN(num) || num < 0) return
    const next = attachments()
      .map(it => {
        if (it.id === id) {
          return num > 0 ? { ...it, count: num } : null
        }
        return it
      })
      .filter((it): it is MailDraftAttachment => it !== null)
    updateAttachments(next)
  }

  const handleToggleSelect = (id: number) => {
    const next = attachments().map(it => (it.id === id ? { ...it, selected: it.selected === false } : it))
    updateAttachments(next)
  }

  const handleToggleSelectAll = () => {
    const nextState = !(attachments().length > 0 && attachments().every(a => a.selected !== false))
    const next = attachments().map(it => ({ ...it, selected: nextState }))
    updateAttachments(next)
  }

  const handleRemove = (id: number) => {
    updateAttachments(attachments().filter(a => a.id !== id))
  }

  const handleClearAll = () => {
    updateAttachments([])
  }

  const checkedAttachments = createMemo(() => attachments().filter(a => a.selected !== false))

  const handleSend = async () => {
    if (!isFormValid() || isSubmitting()) return

    const forbidden = checkedAttachments().find(a => isDisplayOnlyItem(a.id, itemById.get(a.id)?.type, a.name))
    if (forbidden) {
      const isFilm = isTrialSkinFilm(forbidden.id, forbidden.name)
      setToast({
        msg: isFilm
          ? `待发附件包含限时试衣底片「${forbidden.name}」(ID: ${forbidden.id})，系统禁止通过邮件发送！`
          : `待发附件包含仅供图鉴展示的「${forbidden.name}」(ID: ${forbidden.id})，无法通过邮件发送！`,
        tone: 'danger',
      })
      return
    }

    setIsSubmitting(true)
    setToast(null)

    try {
      const payload = {
        uid: server.activeUid(),
        sender: sender().trim(),
        title: title().trim(),
        content: body().trim(),
        attachments: checkedAttachments().map(a => ({
          id: a.id,
          name: a.name,
          number: a.count,
        })),
      }

      const res = await sendGMMail(payload)
      if (res.code === 0) {
        const pushed = (res.data as { pushed?: boolean } | undefined)?.pushed
        const pushNotice = pushed ? ' (已即时推送到在线客户端，红点已点亮)' : ''
        setToast({
          msg: `邮件已成功投递至 UID ${server.activeUid()}（发送 ${checkedAttachments().length} 项附件）${pushNotice}，已在审计日志中登记！`,
          tone: 'success',
        })
        updateAttachments(attachments().filter(a => a.selected === false))
        void loadHistory()
      } else {
        setToast({ msg: res.msg || '投递失败，请检查服务端日志', tone: 'danger' })
      }
    } catch (err: unknown) {
      setToast({ msg: errorMessage(err, '网络请求异常，未能送达'), tone: 'danger' })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div class="space-y-6">
      <PageHeader
        title="邮件系统"
        description="支持正文严苛校验、正版品质槽位附件挂载与独立审计日志持久化。"
        actions={
          <Button
            size="sm"
            variant="ghost"
            class="gap-1.5 text-muted hover:text-foreground"
            onClick={() => void loadHistory()}
            disabled={loadingHistory()}
          >
            <RefreshCw class={cn('size-4', loadingHistory() && 'animate-spin')} />
            刷新数据
          </Button>
        }
      />

      <Show when={toast()}>
        {toast => (
          <div
            class={cn(
              'flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium shadow-sm transition-colors duration-[var(--duration-fast)]',
              toast().tone === 'success'
                ? 'border border-success/30 bg-success/15 text-success'
                : 'border border-danger/30 bg-danger/15 text-danger',
            )}
          >
            <div class="flex items-center gap-2">
              {toast().tone === 'success' ? <Check class="size-4 shrink-0" /> : <AlertCircle class="size-4 shrink-0" />}
              <span>{toast().msg}</span>
            </div>
            <Button size="sm" variant="ghost" class="h-6 px-2 text-xs" onClick={() => setToast(null)}>
              关闭
            </Button>
          </div>
        )}
      </Show>

      <div class="grid min-w-0 items-start gap-6 lg:grid-cols-12">
        <div class="flex min-w-0 flex-col lg:col-span-7">
          <div ref={leftCardRef}>
            <Composer
              sender={sender()}
              title={title()}
              body={body()}
              senderError={senderError()}
              titleError={titleError()}
              bodyError={bodyError()}
              onSenderInput={setSender}
              onTitleInput={setTitle}
              onBodyInput={setBody}
              onAddAttachment={handleAddAttachment}
              onForbidden={msg => setToast({ msg, tone: 'danger' })}
            />
          </div>
        </div>

        <div class="flex min-w-0 flex-col lg:col-span-5">
          <DraftList
            attachments={attachments()}
            activeUid={server.activeUid()}
            formValid={isFormValid()}
            isSubmitting={isSubmitting()}
            leftCardHeight={leftCardHeight()}
            onCountChange={handleCountChange}
            onCountInput={handleDirectCountInput}
            onToggleSelect={handleToggleSelect}
            onToggleSelectAll={handleToggleSelectAll}
            onRemove={handleRemove}
            onClearAll={handleClearAll}
            onSend={() => void handleSend()}
          />
        </div>
      </div>

      <MailHistory
        gmHistory={gmHistory()}
        dbMails={dbMails()}
        loading={loadingHistory()}
        onRefresh={() => void loadHistory()}
      />

      <MailDetailDialog open={detailOpen()} mail={selectedMail()} onClose={() => setDetailOpen(false)} />
    </div>
  )
}
