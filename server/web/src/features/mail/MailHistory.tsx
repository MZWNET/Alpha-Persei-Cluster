import type { DBMailRecord, GMMailRecord } from '../../api/mail'
import type { MailDetailData } from './MailDetailDialog'
import { Eye, RefreshCw } from '@lucide/solid'
import { For, Show, createSignal } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { itemById, itemName } from '../../data/itemCatalog'
import { cn } from '../../lib/classes'
import { MailDetailDialog } from './MailDetailDialog'

type HistoryTab = 'audit' | 'inbox'

export function MailHistory(props: {
  gmHistory: GMMailRecord[]
  dbMails: DBMailRecord[]
  loading: boolean
  onRefresh: () => void
}) {
  const [historyTab, setHistoryTab] = createSignal<HistoryTab>('audit')
  const [detailOpen, setDetailOpen] = createSignal(false)
  const [selectedMail, setSelectedMail] = createSignal<MailDetailData | null>(null)

  const openAuditDetail = (row: GMMailRecord) => {
    setSelectedMail({
      id: row.mail_id || row.id,
      title: row.title,
      sender: row.sender || '隐科组总务部',
      content: row.content,
      sent_at_str: row.sent_at_str || (row.sent_at ? new Date(row.sent_at * 1000).toLocaleString('zh-CN') : '—'),
      attachments: row.attachments || [],
      statusText: row.status || '已入库',
      statusColor: 'success',
      isFromAudit: true,
    })
    setDetailOpen(true)
  }

  const openDbDetail = (mail: DBMailRecord) => {
    setSelectedMail({
      id: mail.mail_id,
      title: mail.title,
      sender: mail.sender || '隐科组总务部',
      content: mail.content,
      sent_at_str: mail.send_time ? new Date(mail.send_time * 1000).toLocaleString('zh-CN') : '—',
      attachments: mail.attachments || [],
      statusText: mail.is_claimed ? '已领取' : mail.attachments?.length ? '未领取' : mail.is_read ? '已读' : '未读',
      statusColor: mail.is_claimed ? 'default' : mail.attachments?.length ? 'warning' : 'default',
      isFromAudit: false,
    })
    setDetailOpen(true)
  }

  return (
    <Section
      title="邮件记录与收件箱状态"
      description="专有审计日志持久化于 server/data/gm_mail_history.json，游戏信箱反映客户端真实状态"
      class="min-w-0"
      actions={
        <div class="flex items-center gap-2">
          <div class="flex rounded-lg bg-surface-secondary p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setHistoryTab('audit')}
              class={cn(
                'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors duration-[var(--duration-fast)]',
                historyTab() === 'audit'
                  ? 'bg-surface font-semibold text-foreground shadow-xs'
                  : 'text-muted hover:text-foreground',
              )}
            >
              GM 派发审计日志 ({props.gmHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('inbox')}
              class={cn(
                'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors duration-[var(--duration-fast)]',
                historyTab() === 'inbox'
                  ? 'bg-surface font-semibold text-foreground shadow-xs'
                  : 'text-muted hover:text-foreground',
              )}
            >
              游戏收件箱 ({props.dbMails.length})
            </button>
          </div>

          <Button
            size="sm"
            variant="ghost"
            class="gap-1 text-xs text-muted hover:text-foreground"
            onClick={props.onRefresh}
            disabled={props.loading}
          >
            <RefreshCw class={cn('size-3.5', props.loading && 'animate-spin')} />
            刷新
          </Button>
        </div>
      }
    >
      <Card class="overflow-hidden">
        <div class="overflow-x-auto">
          <div class="cp-scroll h-[380px] overflow-y-auto">
            <table class="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr class="border-b border-separator/80 bg-surface-secondary/95 text-muted shadow-xs backdrop-blur-xs">
                  <th class="sticky top-0 z-10 w-28 border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 font-medium backdrop-blur-xs">
                    记录/信件编号
                  </th>
                  <th class="sticky top-0 z-10 w-36 border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 font-medium backdrop-blur-xs">
                    派发时间
                  </th>
                  <th class="sticky top-0 z-10 w-28 border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 font-medium backdrop-blur-xs">
                    发件人
                  </th>
                  <th class="sticky top-0 z-10 min-w-[140px] border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 font-medium backdrop-blur-xs">
                    标题
                  </th>
                  <th class="sticky top-0 z-10 border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 font-medium backdrop-blur-xs">
                    附件资产明细
                  </th>
                  <th class="sticky top-0 z-10 w-24 border-b border-separator/80 bg-surface-secondary/95 px-4 py-3 text-end font-medium backdrop-blur-xs">
                    状态
                  </th>
                  <th class="sticky top-0 z-10 w-16 border-b border-separator/80 bg-surface-secondary/95 px-3 py-3 text-center font-medium backdrop-blur-xs">
                    详情
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-separator/40">
                <Show
                  when={historyTab() === 'inbox'}
                  fallback={
                    <Show
                      when={props.gmHistory.length > 0}
                      fallback={
                        <tr>
                          <td colspan={7} class="py-12 text-center text-muted">
                            暂无 GM 邮件派发审计记录
                          </td>
                        </tr>
                      }
                    >
                      <For each={props.gmHistory}>
                        {row => (
                          <tr
                            onClick={() => openAuditDetail(row)}
                            class="group cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-surface-secondary/50"
                          >
                            <td class="px-4 py-3 font-mono text-muted">#{row.mail_id || row.id}</td>
                            <td class="whitespace-nowrap px-4 py-3 font-mono text-muted">
                              {row.sent_at_str ||
                                (row.sent_at ? new Date(row.sent_at * 1000).toLocaleString('zh-CN') : '—')}
                            </td>
                            <td class="whitespace-nowrap px-4 py-3 font-medium">{row.sender || '隐科组总务部'}</td>
                            <td class="max-w-[200px] truncate px-4 py-3 font-medium transition-colors duration-[var(--duration-fast)] group-hover:text-accent">
                              {row.title}
                            </td>
                            <td class="px-4 py-3">
                              <AttachmentChips attachments={row.attachments} />
                            </td>
                            <td class="px-4 py-3 text-end">
                              <Badge tone="success">{row.status || '已入库'}</Badge>
                            </td>
                            <td
                              class="px-3 py-3 text-center"
                              onClick={e => {
                                e.stopPropagation()
                                openAuditDetail(row)
                              }}
                            >
                              <Button
                                size="sm"
                                variant="ghost"
                                class="size-7 text-muted group-hover:text-accent"
                                aria-label="查看邮件正文详情"
                              >
                                <Eye class="size-3.5" />
                              </Button>
                            </td>
                          </tr>
                        )}
                      </For>
                    </Show>
                  }
                >
                  <Show
                    when={props.dbMails.length > 0}
                    fallback={
                      <tr>
                        <td colspan={7} class="py-12 text-center text-muted">
                          当前收件箱无邮件
                        </td>
                      </tr>
                    }
                  >
                    <For each={props.dbMails}>
                      {mail => (
                        <tr
                          onClick={() => openDbDetail(mail)}
                          class="group cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-surface-secondary/50"
                        >
                          <td class="px-4 py-3 font-mono text-muted">#{mail.mail_id}</td>
                          <td class="whitespace-nowrap px-4 py-3 font-mono text-muted">
                            {mail.send_time ? new Date(mail.send_time * 1000).toLocaleString('zh-CN') : '—'}
                          </td>
                          <td class="whitespace-nowrap px-4 py-3 font-medium">{mail.sender || '隐科组总务部'}</td>
                          <td class="max-w-[200px] truncate px-4 py-3 font-medium transition-colors duration-[var(--duration-fast)] group-hover:text-accent">
                            {mail.title}
                          </td>
                          <td class="px-4 py-3">
                            <AttachmentChips attachments={mail.attachments} />
                          </td>
                          <td class="px-4 py-3 text-end">
                            <Badge
                              tone={mail.is_claimed ? 'default' : mail.attachments?.length ? 'warning' : 'default'}
                            >
                              {mail.is_claimed
                                ? '已领取'
                                : mail.attachments?.length
                                  ? '未领取'
                                  : mail.is_read
                                    ? '已读'
                                    : '未读'}
                            </Badge>
                          </td>
                          <td
                            class="px-3 py-3 text-center"
                            onClick={e => {
                              e.stopPropagation()
                              openDbDetail(mail)
                            }}
                          >
                            <Button
                              size="sm"
                              variant="ghost"
                              class="size-7 text-muted group-hover:text-accent"
                              aria-label="查看邮件正文详情"
                            >
                              <Eye class="size-3.5" />
                            </Button>
                          </td>
                        </tr>
                      )}
                    </For>
                  </Show>
                </Show>
              </tbody>
            </table>
          </div>
        </div>
      </Card>

      <MailDetailDialog open={detailOpen()} mail={selectedMail()} onClose={() => setDetailOpen(false)} />
    </Section>
  )
}

function AttachmentChips(props: { attachments: Array<{ id: number; name?: string; number?: number }> | undefined }) {
  return (
    <div class="flex flex-wrap gap-1">
      <Show when={props.attachments && props.attachments.length > 0} fallback={<span class="text-muted">无附件</span>}>
        <For each={props.attachments}>
          {att => {
            const info = itemById.get(att.id)
            return (
              <Badge class="text-[10px]">
                {info ? itemName(info) : `ID ${att.id}`} ×{att.number?.toLocaleString('en-US') ?? 0}
              </Badge>
            )
          }}
        </For>
      </Show>
    </div>
  )
}
