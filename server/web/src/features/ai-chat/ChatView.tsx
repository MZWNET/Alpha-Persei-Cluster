import type {
  CalendarData,
  AIChatContextData,
  AIChatUsage,
  AIChatActivity,
  ApiProfile,
  ChatStickerItem,
  CharacterItem,
  ChatHistoryMessage,
  LeaderboardsData,
  LeaderboardItem,
} from '../../api/aiChat'
import {
  AlertTriangle,
  Bot,
  Calendar,
  Clock,
  Cpu,
  Edit3,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from '@lucide/solid'
import { For, Show, createEffect, createSignal } from 'solid-js'
import { StatCard } from '../../components/layout/StatCard'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, SearchInput, Select } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { CharacterAvatar, AdminAvatar } from './avatars'
import { Leaderboards } from './Leaderboards'
import { ThinkingSelect } from './ThinkingSelect'

const greetingOptions = [
  { value: 'all', label: '全部触发 (节日+生日)' },
  { value: 'holiday', label: '仅节假日' },
  { value: 'birthday', label: '仅角色生日' },
  { value: 'none', label: '静音停用' },
]

const quickPhrases: Array<{ label: string; text: string }> = [
  { label: '你好呀，今天忙不忙？', text: '你好呀，今天忙不忙？' },
  { label: '申请物资补给', text: '能为我提供一些作战物资补给吗？' },
  { label: '一起散步吧', text: '今天天气真好，一起去散步吧！' },
  { label: '生日祝福', text: '今天是我的生日，有什么祝福想对我说吗？' },
]

export function ChatView(props: {
  characters: CharacterItem[]
  selectedChar: CharacterItem
  calendar: CalendarData
  model: string
  messages: ChatHistoryMessage[]
  activity: AIChatActivity['characters']
  routedProfile: ApiProfile | undefined
  modelPool: Record<string, string[]>
  onSwitchModel: (profile: ApiProfile, model: string) => void
  stickers: ChatStickerItem[]
  context: AIChatContextData | null
  usage: AIChatUsage | null
  isCompacting: boolean
  thinking: boolean | null
  thinkingSupported: boolean
  onThinkingChange: (value: boolean | null) => void
  onSticker: (sticker: ChatStickerItem) => void
  onRefreshContext: () => void
  onCompact: () => void
  inputText: string
  isSending: boolean
  isRefreshing: boolean
  activeGreetingCount: number
  onInput: (value: string) => void
  onSend: (content?: string) => void
  onSelectChar: (char: CharacterItem) => void
  onUpdateGreeting: (charId: number, mode: 'all' | 'holiday' | 'birthday' | 'none') => void
  onOpenPersona: (char: CharacterItem) => void
  onClearHistory: () => void
  onRefresh: () => void
  leaderboardsData: LeaderboardsData | null
  activeLeaderboardSourceId: string
  onLeaderboardSourceChange: (id: string) => void
  leaderboardErrors: string[]
  isRefreshingLeaderboard: boolean
  onRefreshLeaderboard: () => void
  onApplyLeaderboardModel: (item: LeaderboardItem) => void
}) {
  const [chatScrollRef, setChatScrollRef] = createSignal<HTMLDivElement | undefined>()
  const [stickerOpen, setStickerOpen] = createSignal(false)
  const [stickerSearch, setStickerSearch] = createSignal('')

  createEffect(
    () => [props.messages, props.isSending] as const,
    () => {
      const el = chatScrollRef()
      if (el) el.scrollTop = el.scrollHeight
    },
  )

  return (
    <div class="space-y-6">
      {/* 指标卡矩阵 */}
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="当前会话修正者" value={props.selectedChar?.char_name || '修正者'} icon={Bot} tone="accent" />
        <StatCard label="驱动引擎模型" value={props.model || '未配置'} icon={Cpu} tone="success" />
        <StatCard
          label="今日历法与节气"
          value={
            props.calendar?.today?.solar_term ||
            props.calendar?.today?.lunar_date ||
            props.calendar?.today?.lunar_str ||
            '暂无数据'
          }
          icon={Calendar}
          tone="default"
        />
        <StatCard label="问候调度并发槽" value="3 线程并发池" icon={Sparkles} tone="warning" />
      </div>

      {/* 深空日历与节气诊断横幅 */}
      <Card class="overflow-hidden p-4 shadow-none">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-separator/60 pb-3">
          <div class="flex items-center gap-3">
            <div class="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Calendar class="size-5" />
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-semibold tracking-tight">
                  公历 {props.calendar?.today?.solar_date || props.calendar?.today?.date || '暂无数据'} · 农历{' '}
                  {props.calendar?.today?.lunar_date || props.calendar?.today?.lunar_str || '暂无数据'}
                </span>
                <span class="rounded-md bg-accent-soft px-1.5 py-0.5 text-xs text-accent-soft-foreground">
                  节气：{props.calendar?.today?.solar_term || '非交节期'}
                </span>
                <Show when={props.calendar?.today?.is_player_birthday}>
                  <span class="rounded-md bg-danger-soft px-1.5 py-0.5 text-xs text-danger-soft-foreground">
                    管理员生日特权激活
                  </span>
                </Show>
                <Show when={(props.calendar?.today?.holidays || []).length > 0}>
                  <span class="rounded-md bg-success-soft px-1.5 py-0.5 text-xs text-success-soft-foreground">
                    节日: {(props.calendar?.today?.holidays || []).join(', ')}
                  </span>
                </Show>
              </div>
              <p class="mt-0.5 text-xs text-muted">
                内置紫金山天文台太阳黄经离线算法，100% 摆脱大模型联网依赖，精准驱动全天候节日与生日事件。
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="ghost"
            class="gap-1.5 text-xs"
            disabled={props.isRefreshing}
            onClick={props.onRefresh}
          >
            <RefreshCw class={cn('size-3.5', props.isRefreshing && 'animate-spin')} />
            刷新数据
          </Button>
        </div>

        {/* 当月寿星走廊 */}
        <div class="flex items-center gap-2.5 overflow-x-auto pt-3 text-xs">
          <span class="flex shrink-0 items-center gap-1 font-semibold text-muted">
            <Clock class="size-3.5" />
            {props.calendar.current_month}月寿星修正者 (
            {props.calendar?.total_month_birthdays ?? (props.calendar?.month_heroes || []).length}人):
          </span>
          <div class="flex shrink-0 items-center gap-2">
            <For each={props.calendar?.month_heroes || []}>
              {hero => (
                <span
                  class={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px]',
                    hero.is_today
                      ? 'border-danger/40 bg-danger-soft font-semibold text-danger'
                      : 'border-separator bg-background text-foreground',
                  )}
                >
                  <span>{hero.hero_name}</span>
                  <span class="text-muted">({hero.birthday})</span>
                  <Show when={hero.is_today}>
                    <span class="rounded-full bg-danger px-1 text-[9px] text-white">今日</span>
                  </Show>
                </span>
              )}
            </For>
          </div>
        </div>
      </Card>

      {/* 并发额度警告栏 */}
      <Show when={props.activeGreetingCount > 3}>
        <div class="flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft p-3.5 text-xs text-warning-soft-foreground">
          <div class="flex items-center gap-2.5">
            <AlertTriangle class="size-4 shrink-0 text-warning" />
            <span>
              <strong>并发额度与 Token 消耗提示：</strong>
              当前已有 <span class="font-bold underline">{props.activeGreetingCount}</span>{' '}
              位修正者启用节假日/生日自动问候。 多角色并发将消耗更多 API 额度，底层已开启 3 线程并发隔离池保护。
            </span>
          </div>
          <span class="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs text-warning-soft-foreground">
            3-Thread Pool Active
          </span>
        </div>
      </Show>

      {/* 主工作区：左侧独立卡片名册 + 右侧对话沙盒 */}
      <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* 左侧：名册与派遣策略 (7列) */}
        <div class="space-y-4 lg:col-span-7">
          <Card class="flex h-[700px] flex-col overflow-hidden rounded-2xl shadow-none">
            {/* 卡片顶栏 */}
            <div class="flex shrink-0 items-center justify-between border-b border-separator/60 bg-muted/5 p-4">
              <div class="flex items-center gap-2.5">
                <div class="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Bot class="size-4" />
                </div>
                <div>
                  <h3 class="text-sm font-semibold tracking-tight">修正者名册与问候策略</h3>
                  <p class="text-xs text-muted">独立配置每位修正者的节气与节日问候触发规则</p>
                </div>
              </div>
              <span class="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-xs text-accent-soft-foreground">
                {props.characters.length} 位修正者在役
              </span>
            </div>

            {/* 名册滚动区 */}
            <div class="cp-scroll flex-1 overflow-y-auto p-3">
              <div class="space-y-2.5">
                <For
                  each={[...props.characters].sort((a, b) => {
                    const aActivity = props.activity.find(item => item.char_id === a.char_id)
                    const bActivity = props.activity.find(item => item.char_id === b.char_id)
                    return (
                      Number((bActivity?.proactive_unread ?? 0) > 0) - Number((aActivity?.proactive_unread ?? 0) > 0) ||
                      Math.max(b.last_time || 0, bActivity?.last_time || 0) -
                        Math.max(a.last_time || 0, aActivity?.last_time || 0)
                    )
                  })}
                >
                  {char => (
                    <CharacterCard
                      char={char}
                      unread={props.activity.find(item => item.char_id === char.char_id)?.proactive_unread ?? 0}
                      selected={props.selectedChar?.char_id === char.char_id}
                      onSelect={() => props.onSelectChar(char)}
                      onOpenPersona={() => props.onOpenPersona(char)}
                      onUpdateGreeting={mode => props.onUpdateGreeting(char.char_id, mode)}
                    />
                  )}
                </For>
              </div>
            </div>

            {/* 卡片底栏 */}
            <div class="flex shrink-0 items-center justify-between border-t border-separator/60 bg-muted/5 px-4 py-2.5 text-xs text-muted">
              <div class="flex items-center gap-2">
                <span class="size-2 animate-pulse rounded-full bg-success" />
                <span class="font-mono text-[11px]">离线万年历调度就绪 · 活跃问候 {props.activeGreetingCount} 位</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                class="h-7 rounded-lg text-[11px] text-muted hover:text-foreground"
                onClick={props.onRefresh}
              >
                <RefreshCw class={cn('size-3', props.isRefreshing && 'animate-spin')} />
                同步名册
              </Button>
            </div>
          </Card>
        </div>

        {/* 右侧：即时拟真交互对话视窗 (5列) - 等高 700px */}
        <div class="space-y-4 lg:col-span-5">
          <Card class="flex h-[700px] flex-col overflow-hidden rounded-2xl shadow-none">
            {/* 顶栏 */}
            <div class="flex shrink-0 items-center justify-between border-b border-separator/60 bg-surface px-4 py-3">
              <div class="flex items-center gap-3">
                <CharacterAvatar
                  src={props.selectedChar?.avatar}
                  name={props.selectedChar?.char_name}
                  size="sm"
                  class="size-9"
                />
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs font-semibold text-foreground">
                      {props.selectedChar?.char_name || '修正者'}
                    </span>
                    <span class="h-4.5 rounded-lg px-1.5 text-[10px] text-accent-soft-foreground">
                      {props.selectedChar?.ip_location || '同服'}
                    </span>
                  </div>
                  <p class="mt-0.5 max-w-[200px] truncate text-[10px] text-muted">
                    模型: {props.model || 'gemini-3.8-flash'} · 会话 {props.messages.length} 轮
                  </p>
                </div>
              </div>

              <div class="flex items-center gap-1">
                <IconButton
                  label="查看/编辑当前人设"
                  class="rounded-xl text-muted hover:bg-accent-soft hover:text-accent"
                  onClick={() => props.onOpenPersona(props.selectedChar)}
                >
                  <Edit3 class="size-3.5" />
                </IconButton>
                <IconButton
                  label="清空当前历史对话记忆"
                  class="rounded-xl text-muted hover:bg-danger-soft hover:text-danger"
                  onClick={props.onClearHistory}
                >
                  <Trash2 class="size-3.5" />
                </IconButton>
              </div>
            </div>
            <Show when={props.routedProfile}>
              {profile => (
                <Field label="当前角色模型" class="px-3 py-2">
                  <Select
                    value={profile().model}
                    options={[...new Set([profile().model, ...(props.modelPool[profile().provider] ?? [])])].map(
                      model => ({ value: model, label: model }),
                    )}
                    onValueChange={model => props.onSwitchModel(profile(), model)}
                  />
                </Field>
              )}
            </Show>

            {/* 消息滚动流 */}
            <div ref={setChatScrollRef} class="cp-scroll flex-1 space-y-5 overflow-y-auto bg-background/35 p-4">
              <Show
                when={props.messages.length > 0}
                fallback={
                  <div class="flex h-full min-h-[360px] flex-col items-center justify-center p-6 text-center text-muted">
                    <div class="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-secondary text-muted shadow-inner">
                      <MessageSquare class="size-6 text-muted" />
                    </div>
                    <p class="text-xs font-semibold text-foreground">暂无历史对话记忆</p>
                    <p class="mt-1 max-w-[260px] text-[11px] leading-relaxed text-muted">
                      当前角色在服务端没有对话记忆或已被清空。在下方发送讯息即可开启全新会话。
                    </p>
                  </div>
                }
              >
                <For each={props.messages}>
                  {msg => (
                    <ChatBubble msg={msg} char={props.selectedChar} model={props.model} stickers={props.stickers} />
                  )}
                </For>
              </Show>

              <Show when={props.isSending}>
                <div class="flex max-w-[85%] items-start gap-2.5">
                  <CharacterAvatar
                    src={props.selectedChar.avatar}
                    name={props.selectedChar.char_name}
                    size="sm"
                    class="mt-0.5 animate-pulse"
                  />
                  <div class="flex flex-col items-start space-y-1">
                    <span class="px-1 text-[10px] text-muted">{props.selectedChar.char_name}</span>
                    <div class="flex items-center gap-2 rounded-2xl border border-separator/70 bg-surface px-4 py-2.5 text-xs text-muted">
                      <span class="inline-flex items-center gap-1">
                        <span class="size-1.5 animate-bounce rounded-full bg-accent" />
                        <span class="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:0.2s]" />
                        <span class="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:0.4s]" />
                      </span>
                      <span class="text-xs">正在思考并组织回复...</span>
                    </div>
                  </div>
                </div>
              </Show>
            </div>

            {/* 快捷测试胶囊 */}
            <div class="cp-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-separator/60 bg-surface p-2 text-[11px]">
              <span class="ml-1 shrink-0 text-[10px] font-medium text-muted">快捷语:</span>
              <For each={quickPhrases}>
                {phrase => (
                  <Button
                    size="sm"
                    variant="secondary"
                    class="h-7 shrink-0 rounded-xl border border-separator/60 px-2.5 text-[11px]"
                    onClick={() => props.onSend(phrase.text)}
                  >
                    {phrase.label}
                  </Button>
                )}
              </For>
            </div>

            {/* 输入发送栏 */}
            <details class="border-t border-separator bg-surface px-3 py-2 text-xs">
              <summary class="cursor-pointer">
                上下文用量{' '}
                {props.context
                  ? `${props.context.used_tokens.toLocaleString()} / ${props.context.context_window_tokens.toLocaleString()}`
                  : '暂无数据'}
              </summary>
              <div class="space-y-2 pt-2">
                <p>
                  回复预留 {props.context?.reserved_output_tokens.toLocaleString() ?? '—'} ·{' '}
                  {props.context?.has_summary ? '已含摘要' : '暂无摘要'}
                </p>
                <p>
                  上次实际用量：输入 {props.usage?.input_tokens ?? '—'} · 输出 {props.usage?.output_tokens ?? '—'} ·
                  思考 {props.usage?.reasoning_tokens ?? '—'}
                </p>
                <For each={props.context?.recent_events ?? []}>{event => <p>{event.name}</p>}</For>
                <div class="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={props.onRefreshContext}>
                    刷新
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={props.isCompacting || props.isSending}
                    onClick={props.onCompact}
                  >
                    {props.isCompacting ? '压缩中…' : '压缩上下文'}
                  </Button>
                </div>
              </div>
            </details>
            <Show when={stickerOpen()}>
              <div class="space-y-2 border-t border-separator bg-surface p-3">
                <Field label="搜索表情">
                  <SearchInput
                    value={stickerSearch()}
                    onValueChange={setStickerSearch}
                    placeholder="搜索表情或修正者"
                  />
                </Field>
                <div class="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto">
                  <For
                    each={props.stickers.filter(sticker =>
                      `${sticker.name} ${sticker.hero_name ?? ''} ${sticker.emotion_tag ?? ''} ${sticker.id}`
                        .toLowerCase()
                        .includes(stickerSearch().trim().toLowerCase()),
                    )}
                    fallback={<p class="text-muted">暂无匹配表情</p>}
                  >
                    {sticker => (
                      <button
                        type="button"
                        disabled={props.isSending || props.isCompacting}
                        class="rounded-xl border border-separator p-2 text-xs hover:border-accent/50 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => {
                          setStickerOpen(false)
                          props.onSticker(sticker)
                        }}
                      >
                        <img src={sticker.icon_url} alt="" loading="lazy" class="mx-auto size-12 object-contain" />
                        <span>{sticker.name}</span>
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>
            <div class="flex shrink-0 items-center gap-2 border-t border-separator bg-surface p-3">
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={stickerOpen()}
                onClick={() => setStickerOpen(!stickerOpen())}
              >
                表情
              </Button>
              <input
                type="text"
                placeholder={`与 ${props.selectedChar.char_name} 交流... (回车发送)`}
                value={props.inputText}
                onInput={e => props.onInput(e.currentTarget.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
                    e.preventDefault()
                    props.onSend()
                  }
                }}
                disabled={props.isSending}
                class="flex-1 rounded-2xl border border-separator bg-background px-3.5 py-2 text-xs text-foreground shadow-none outline-none focus:border-accent"
              />
              <Field label="本次思考模式">
                <ThinkingSelect
                  class="w-28"
                  disabled={!props.thinkingSupported || props.isSending}
                  value={props.thinking}
                  defaultLabel="默认思考"
                  enabledLabel="开启思考"
                  disabledLabel="关闭思考"
                  onChange={props.onThinkingChange}
                />
              </Field>
              <Button
                size="sm"
                class="h-8.5 rounded-xl px-3.5"
                disabled={props.isSending || !props.inputText.trim()}
                onClick={() => props.onSend()}
              >
                <Send class="size-3.5" />
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <Leaderboards
        data={props.leaderboardsData}
        activeSourceId={props.activeLeaderboardSourceId}
        onSourceChange={props.onLeaderboardSourceChange}
        errors={props.leaderboardErrors}
        isRefreshing={props.isRefreshingLeaderboard}
        onRefresh={props.onRefreshLeaderboard}
        onApplyModel={props.onApplyLeaderboardModel}
        currentModel={props.model}
      />
    </div>
  )
}

function CharacterCard(props: {
  char: CharacterItem
  unread: number
  selected: boolean
  onSelect: () => void
  onOpenPersona: () => void
  onUpdateGreeting: (mode: 'all' | 'holiday' | 'birthday' | 'none') => void
}) {
  return (
    <div
      class={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border p-3.5 transition-colors',
        props.selected
          ? 'border-accent/55 bg-accent-soft/55'
          : 'border-separator bg-surface hover:border-accent/30 hover:bg-surface-secondary/45',
      )}
    >
      <div class="flex min-w-0 items-center gap-3">
        <CharacterAvatar src={props.char.avatar} name={props.char.char_name} size="md" class="size-10" />
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="truncate text-xs font-semibold">{props.char.char_name}</span>
            <Show when={props.unread > 0}>
              <span class="rounded-full bg-accent px-1.5 text-accent-foreground">{props.unread} 未读</span>
            </Show>
            <span class="rounded-lg bg-muted/20 px-1.5 py-0.5 font-mono text-[10px] text-muted">
              {props.char.ip_location}
            </span>
            <span class="font-mono text-[10px] text-muted">生日: {props.char.birthday || '未录入'}</span>
          </div>
          <p class="mt-0.5 truncate text-xs text-muted">{props.char.sign || props.char.greeting_msg}</p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <Select
          class="w-[180px] shrink-0"
          options={greetingOptions}
          value={props.char.greeting_mode}
          onValueChange={mode => props.onUpdateGreeting(mode as 'all' | 'holiday' | 'birthday' | 'none')}
        />
        <IconButton
          label="人设 Prompt 调优"
          class="size-8 rounded-xl text-muted hover:bg-accent-soft hover:text-accent"
          onClick={props.onOpenPersona}
        >
          <Edit3 class="size-3.5" />
        </IconButton>
        <Button
          size="sm"
          variant={props.selected ? 'primary' : 'secondary'}
          class="h-8.5 rounded-xl px-3 text-xs font-medium"
          onClick={props.onSelect}
        >
          {props.selected ? '会话中' : '发起会话'}
        </Button>
      </div>
    </div>
  )
}

function ChatBubble(props: {
  msg: ChatHistoryMessage
  char: CharacterItem
  model: string
  stickers: ChatStickerItem[]
}) {
  const isUser = () => props.msg.role === 'user'
  const sticker = () => props.stickers.find(item => item.id === props.msg.sticker_id)
  const msgDateStr = () =>
    new Date(props.msg.timestamp * 1000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })

  return (
    <Show
      when={isUser()}
      fallback={
        <div class="flex max-w-[90%] items-start gap-2.5 sm:max-w-[85%]">
          <CharacterAvatar src={props.char.avatar} name={props.char.char_name} size="sm" class="mt-0.5" />
          <div class="flex flex-col items-start space-y-1">
            <div class="flex items-center gap-1.5 px-1 text-[10px] text-muted">
              <span class="font-semibold text-foreground">{props.char.char_name}</span>
              <span class="rounded-md bg-muted/20 px-1 font-mono text-[9px] text-muted">{props.char.ip_location}</span>
              <span>·</span>
              <span class="font-mono">{msgDateStr()}</span>
            </div>
            <div class="rounded-2xl border border-separator/70 bg-surface px-4 py-3 text-xs leading-relaxed text-foreground shadow-none">
              <Show when={props.msg.sticker_icon_url || sticker()?.icon_url}>
                {url => (
                  <img
                    src={url()}
                    alt={props.msg.sticker_name || sticker()?.name || '表情'}
                    class="size-20 object-contain"
                  />
                )}
              </Show>
              <p class="whitespace-pre-wrap select-text">{props.msg.content}</p>
            </div>
            <For each={props.msg.mail_records ?? []}>
              {mail => (
                <div class="rounded-xl border border-separator bg-surface p-3 text-xs">
                  <strong>
                    已投递邮件：{mail.title} #{mail.mail_id}
                  </strong>
                  <p class="whitespace-pre-wrap">{mail.content}</p>
                  <For each={mail.attachments}>
                    {item => (
                      <span class="mr-2">
                        {item.name || item.id} × {item.number}
                      </span>
                    )}
                  </For>
                </div>
              )}
            </For>
            <div class="flex items-center gap-2 px-2 font-mono text-[10px] text-muted">
              <span>{props.msg.model || props.model}</span>
              <Show when={props.msg.latency_ms !== undefined}>
                <span>·</span>
                <span>{props.msg.latency_ms}ms</span>
              </Show>
              <Show when={props.msg.is_fallback}>
                <span class="h-4 rounded-full bg-warning-soft px-1.5 text-[9px] text-warning-soft-foreground">
                  规则引擎降级
                </span>
              </Show>
              <Show when={props.msg.proactive_reason}>
                <span>主动 · {props.msg.proactive_reason}</span>
              </Show>
              <Show when={props.msg.thinking_enabled !== undefined && props.msg.thinking_enabled !== null}>
                <span>{props.msg.thinking_enabled ? '思考已开启' : '思考已关闭'}</span>
              </Show>
              <Show when={props.msg.vision_fallback}>
                <span>图片失败转文字</span>
              </Show>
              <Show when={!props.msg.vision_fallback && props.msg.input_mode === 'vision'}>
                <span>视觉识图</span>
              </Show>
              <For each={props.msg.tool_trace ?? []}>
                {tool => (
                  <span>
                    {tool.ok ? '✓' : '×'} {tool.name}
                  </span>
                )}
              </For>
            </div>
          </div>
        </div>
      }
    >
      <div class="ml-auto flex max-w-[90%] items-start justify-end gap-2.5 sm:max-w-[85%]">
        <div class="flex flex-col items-end space-y-1">
          <div class="flex items-center gap-1.5 px-1 text-[10px] text-muted">
            <span class="font-medium text-foreground">管理员</span>
            <span>·</span>
            <span class="font-mono">{msgDateStr()}</span>
          </div>
          <div class="rounded-2xl bg-accent px-4 py-2.5 text-xs leading-relaxed text-accent-foreground shadow-none">
            <Show when={props.msg.sticker_icon_url || sticker()?.icon_url}>
              {url => (
                <img
                  src={url()}
                  alt={props.msg.sticker_name || sticker()?.name || '表情'}
                  class="size-20 object-contain"
                />
              )}
            </Show>
            <p class="whitespace-pre-wrap select-text">{props.msg.content}</p>
          </div>
        </div>
        <AdminAvatar size="sm" class="mt-0.5" />
      </div>
    </Show>
  )
}
