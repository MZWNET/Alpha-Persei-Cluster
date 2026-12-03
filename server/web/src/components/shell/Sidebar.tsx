import type { OverviewStatusData } from '../../api/overview'
import type { NavItem } from './navigation'
import { Hexagon } from '@lucide/solid'
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { cn } from '../../lib/classes'
import { loadMailDraft } from '../../lib/mailDraft'
import { useServer } from '../../state/server'
import { IconBadge } from '../layout/IconBadge'
import { StatusDot } from '../layout/StatusDot'
import { navItems } from './navigation'

function uptimeLabel(status: OverviewStatusData | null, isOnline: boolean): string {
  if (!isOnline) return '—'
  if (status?.uptime_formatted) return status.uptime_formatted
  const seconds = status?.uptime?.local_seconds
  if (seconds !== undefined) {
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
  }
  return '0h 0m'
}

export function Sidebar(props: { active: string; onSelectTab: (id: string) => void }) {
  const server = useServer()
  const workspaceName = createMemo(
    () => server.managedSave()?.name || (server.saveCatalogLoading() ? '读取存档…' : '尚未选择存档'),
  )
  const [mailDraftCount, setMailDraftCount] = createSignal(loadMailDraft().length)
  const badgeFor = (item: NavItem) =>
    item.id === 'mail' ? mailDraftCount() > 0 && String(mailDraftCount()) : item.badge

  onSettled(() => {
    const refresh = () => setMailDraftCount(loadMailDraft().length)
    const events = ['mail-draft-updated', 'storage', 'focus']
    for (const name of events) window.addEventListener(name, refresh)
    return () => {
      for (const name of events) window.removeEventListener(name, refresh)
    }
  })

  return (
    <aside class="sticky top-[4.5rem] flex w-[60px] shrink-0 flex-col gap-3 md:w-[232px]">
      <div class="flex items-center gap-2.5 rounded-2xl bg-surface p-2.5 shadow-surface md:p-3">
        <IconBadge icon={Hexagon} tone={server.isOnline() ? 'accent' : 'default'} size="sm" />
        <div class="hidden min-w-0 flex-1 md:block">
          <div class="truncate text-[13px] font-semibold" title={workspaceName()}>
            {workspaceName()}
          </div>
          <div class="truncate font-mono text-[11px] text-muted">
            {server.resVersionInfo()?.current_version
              ? `Build ${server.resVersionInfo()?.current_version} · 存档工作区`
              : '存档工作区'}
          </div>
        </div>
      </div>

      <nav aria-label="控制面板导航" class="flex w-full flex-col gap-0.5 rounded-lg bg-muted/10 p-1.5">
        <For each={navItems}>
          {item => (
            <button
              type="button"
              aria-current={props.active === item.id ? 'page' : undefined}
              onClick={() => props.onSelectTab(item.id)}
              class={cn(
                'relative flex h-9 w-full min-w-0 items-center justify-center gap-2.5 rounded-md px-2 text-start transition-colors duration-[var(--duration-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 md:justify-start md:px-3',
                props.active === item.id
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-muted hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <Show when={item.groupStart}>
                <span class="absolute top-0 right-0 left-0 h-px bg-separator" />
              </Show>
              <item.icon class="size-4 shrink-0" strokeWidth={2} />
              <span class="hidden min-w-0 flex-1 truncate md:block">{item.label}</span>
              <Show when={badgeFor(item)}>
                {badge => (
                  <span class="hidden shrink-0 rounded-full bg-danger px-1.5 py-px text-[10px] leading-4 font-medium tabular-nums text-white md:block">
                    {badge()}
                  </span>
                )}
              </Show>
            </button>
          )}
        </For>
      </nav>

      <div class="hidden rounded-2xl bg-surface p-3.5 shadow-surface md:block">
        <div class="flex items-center gap-2">
          <StatusDot tone={server.isOnline() ? 'success' : 'warning'} pulse={server.isOnline()} />
          <span class="text-xs font-medium">{server.isOnline() ? '服务运行中' : '未连接服务'}</span>
        </div>
        <dl class="mt-2.5 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <dt class="text-xs text-muted">版本</dt>
            <dd class="font-mono text-xs tabular-nums">
              {server.status()?.version ?? (server.isOnline() ? '未登记' : '—')}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-xs text-muted">在线玩家</dt>
            <dd class="text-xs tabular-nums">{server.isOnline() ? (server.status()?.online_users ?? '—') : 0}</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-xs text-muted">运行时长</dt>
            <dd class="text-xs tabular-nums">{uptimeLabel(server.status(), server.isOnline())}</dd>
          </div>
        </dl>
      </div>
    </aside>
  )
}
