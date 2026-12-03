import type { ApiProfile, ApiProfiles, CharacterItem } from '../../api/aiChat'
import type { ProviderPreset } from './providerPresets'
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from '@lucide/solid'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Checkbox } from '../../components/ui/Checkbox'
import { Field, Input, Select, TextArea } from '../../components/ui/Field'
import { cn } from '../../lib/classes'
import { ProviderLogo } from './providerBrand'
import { providerPresets as providerPresetList } from './providerPresets'
import { ThinkingSelect } from './ThinkingSelect'

export interface ConnectionResult {
  success?: boolean
  latency_ms?: number
  msg?: string
  error?: string | null
  provider?: string
  model?: string
}

export interface TestChatReply {
  query: string
  reply: string
  latency_ms?: number
}

export function ConfigView(props: {
  apiProfiles: ApiProfiles
  selectedApi: string
  apiName: string
  apiBusy: boolean
  apiLoadError: string
  isRefreshing: boolean
  isTestingConn: boolean
  connResult: ConnectionResult | null
  testChatInput: string
  isTestChatSending: boolean
  testChatReply: TestChatReply | null
  characters: CharacterItem[]
  activePreset: ProviderPreset
  editingConfig: ApiProfile | undefined
  activeApiConfig: ApiProfile | undefined
  editProvider: string
  editModel: string
  editBaseUrl: string
  editApiKey: string
  showApiKey: boolean
  editTimeout: string
  editMaxTokens: string
  editTemp: string
  editMaxHistoryTurns: string
  editSystemPrefix: string
  editType: string
  editContextWindow: string
  editSupportsVision: boolean
  editThinking: boolean | null
  testThinking: boolean | null
  modelPool: string[]
  isSyncingModels: boolean
  onTypeInput: (value: string) => void
  onContextWindowInput: (value: string) => void
  onSupportsVisionInput: (value: boolean) => void
  onThinkingInput: (value: boolean | null) => void
  onTestThinkingInput: (value: boolean | null) => void
  onSyncModels: () => void
  onAddModel: (model: string) => void
  onRemoveModel: (model: string) => void
  onResetModels: () => void
  selectedChar: CharacterItem | null
  onSelectApi: (profile?: ApiProfile) => void
  onApiNameInput: (value: string) => void
  onAddApi: () => void
  onRemoveApi: () => void
  onClearKey: () => void
  onActivateApi: (id: string) => void
  onRouteChar: (charId: number, profileId: string) => void
  onApiKeyInput: (value: string) => void
  onToggleShowApiKey: () => void
  onSelectPreset: (preset: ProviderPreset) => void
  onBaseUrlInput: (value: string) => void
  onModelInput: (value: string) => void
  onTimeoutInput: (value: string) => void
  onMaxTokensInput: (value: string) => void
  onTempInput: (value: string) => void
  onMaxHistoryTurnsInput: (value: string) => void
  onSystemPrefixInput: (value: string) => void
  onSaveModel: () => void
  onTestConnection: () => void
  onTestChatInput: (value: string) => void
  onTestChatSend: () => void
}) {
  const [modelSearch, setModelSearch] = createSignal('')
  const [newModel, setNewModel] = createSignal('')

  const candidateModels = createMemo(() => {
    const q = modelSearch().trim().toLowerCase()
    const candidates = props.modelPool
    if (!q) return candidates
    return candidates.filter(m => m.toLowerCase().includes(q))
  })

  const routeOptions = () => [
    { value: 'default', label: '跟随默认' },
    ...props.apiProfiles.profiles.map(p => ({ value: p.id, label: p.name })),
  ]

  return (
    <div class="space-y-6" id="llm-config-section">
      <Card class="space-y-4 p-5">
        <div>
          <h2 class="font-semibold">API 配置管理</h2>
          <p class="text-xs text-muted">
            在这里新增、编辑密钥并保存到当前存档；下方选择生效配置。编辑其他配置不会自动切换当前默认API。
          </p>
        </div>
        <div class="flex flex-wrap items-end gap-3">
          <Field label="正在编辑的配置" class="min-w-56 flex-1">
            <Select
              value={props.selectedApi || 'new'}
              disabled={props.apiBusy}
              options={[
                { value: 'new', label: '新增配置' },
                ...props.apiProfiles.profiles.map(p => ({
                  value: p.id,
                  label: p.name + (p.id === props.apiProfiles.active_id ? ' · 默认' : ''),
                })),
              ]}
              onValueChange={id => props.onSelectApi(props.apiProfiles.profiles.find(p => p.id === id))}
            />
          </Field>
          <Field label="配置名称" class="min-w-48 flex-1">
            <Input
              value={props.apiName}
              maxlength={64}
              disabled={props.apiBusy}
              onInput={e => props.onApiNameInput(e.currentTarget.value)}
            />
          </Field>
          <Button disabled={props.apiBusy} onClick={props.onAddApi}>
            新增 API
          </Button>
          <Button disabled={props.apiBusy || !props.selectedApi} onClick={props.onRemoveApi}>
            移除配置
          </Button>
          <Button disabled={props.apiBusy || !props.selectedApi} onClick={props.onClearKey}>
            清除密钥
          </Button>
        </div>

        {/* 编辑配置的密钥 (API Key) */}
        <div class="space-y-1">
          <div class="mb-1 flex items-center justify-between">
            <span class="text-xs font-semibold text-foreground">编辑配置的密钥 (API Key)</span>
            <span class="font-mono text-[10px] text-muted">
              {props.editingConfig?.has_api_key ? '已保存（脱敏显示）' : '未保存密钥'}
            </span>
          </div>
          <div class="relative">
            <Input
              type={props.showApiKey ? 'text' : 'password'}
              value={props.editApiKey}
              placeholder={
                props.editingConfig?.has_api_key
                  ? `留空保持当前配置 (${props.editingConfig.api_key_masked})`
                  : '请输入您的 API 密钥...'
              }
              class="rounded-xl pr-9 font-mono text-xs"
              onInput={e => props.onApiKeyInput(e.currentTarget.value)}
            />
            <button
              type="button"
              aria-label="显示或隐藏密钥"
              onClick={() => props.onToggleShowApiKey()}
              class="absolute right-1 top-1 flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-foreground"
            >
              <Show when={props.showApiKey} fallback={<Eye class="size-3.5" />}>
                <EyeOff class="size-3.5" />
              </Show>
            </button>
          </div>
          <p class="mt-1 text-[11px] text-muted">
            密钥保存在当前存档数据库中。网页只读取掩码；新存档不会继承这些密钥。
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-xs text-muted">
            服务商、接口地址和模型参数在下方编辑；首个配置会自动启用，后续新增配置由下方选择启用。
          </p>
          <Button disabled={props.apiBusy || props.isRefreshing} onClick={props.onSaveModel}>
            <ShieldCheck class="size-4" />
            {props.apiBusy ? '正在保存…' : '保存 API 配置'}
          </Button>
        </div>
        <Show when={props.apiLoadError}>
          <p role="alert" class="text-sm text-danger">
            {props.apiLoadError}
          </p>
        </Show>
      </Card>

      {/* 1. 模型引擎状态总览卡片 */}
      <Card class="rounded-2xl border border-separator/80 bg-surface p-4 shadow-none">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            <div class="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Cpu class="size-6" />
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-base font-bold text-foreground">大模型接入与推理引擎</h2>
                <span class="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-xs text-accent-soft-foreground">
                  {props.activeApiConfig?.provider || '未配置API'}
                </span>
                <Show
                  when={props.activeApiConfig?.has_api_key}
                  fallback={
                    <span class="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs text-warning-soft-foreground">
                      未配置 API 密钥
                    </span>
                  }
                >
                  <span class="rounded-md bg-success-soft px-1.5 py-0.5 text-xs text-success-soft-foreground">
                    密钥受控保护中
                  </span>
                </Show>
              </div>
              <p class="mt-1 flex items-center gap-2 text-xs text-muted">
                <span>
                  当前生效模型：
                  <strong class="font-mono text-foreground">{props.activeApiConfig?.model || '未配置API'}</strong>
                </span>
                <span>·</span>
                <span class="max-w-[380px] truncate">
                  基址：
                  <span class="font-mono text-muted">{props.activeApiConfig?.base_url || '未配置'}</span>
                </span>
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <Show when={props.connResult}>
              <div
                class={cn(
                  'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium',
                  props.connResult!.success
                    ? 'border-success/40 bg-success-soft text-success'
                    : 'border-danger/40 bg-danger-soft text-danger',
                )}
              >
                <Show when={props.connResult!.success} fallback={<AlertTriangle class="size-4 shrink-0" />}>
                  <CheckCircle2 class="size-4 shrink-0" />
                </Show>
                <span>
                  {props.connResult!.success ? `端点就绪 (${props.connResult!.latency_ms ?? 0}ms)` : '连接探测异常'}
                </span>
              </div>
            </Show>
            <Button
              size="sm"
              class="gap-1.5 rounded-xl px-4 text-xs font-semibold"
              disabled={props.apiBusy || props.isRefreshing}
              onClick={props.onSaveModel}
            >
              <ShieldCheck class="size-4" />
              保存编辑配置
            </Button>
          </div>
        </div>
      </Card>

      {/* 2. 主体双栏：左 7 列（服务商与网关端点） + 右 5 列（推理调优与实时诊断） */}
      <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* 左侧 7 列：服务商与网关端点卡片 */}
        <div class="space-y-4 lg:col-span-7">
          <Card class="flex flex-col space-y-5 overflow-hidden rounded-2xl p-5 shadow-none">
            {/* 标题 */}
            <div class="flex items-center justify-between border-b border-separator/60 pb-3.5">
              <div class="flex items-center gap-2.5">
                <div class="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">
                  <SlidersHorizontal class="size-4" />
                </div>
                <div>
                  <h3 class="text-sm font-semibold tracking-tight">编辑配置：{props.apiName}</h3>
                  <p class="text-xs text-muted">修改上方选中配置的服务商、接口地址与模型；保存后更新该配置</p>
                </div>
              </div>
              <span class="rounded-md bg-muted/10 px-1.5 py-0.5 text-xs text-foreground">保存到当前存档</span>
            </div>

            {/* 厂商预设矩阵 */}
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-foreground">快速预设厂商 (Preset Provider)</span>
                <span class="text-[11px] text-muted">点击快速回填官方端点与推荐模型</span>
              </div>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <For each={providerPresetList}>
                  {preset => (
                    <PresetCard
                      preset={preset}
                      selected={props.editProvider === preset.id}
                      onSelect={() => props.onSelectPreset(preset)}
                    />
                  )}
                </For>
              </div>
            </div>

            {/* API 基础地址 (Base URL) */}
            <Field
              label="API 基础基址 (Base URL)"
              description="自定义第三方兼容端点，通常以 /v1 或 /v1beta/openai 结尾。"
            >
              <div class="mb-1 flex justify-end">
                <span class="font-mono text-[11px] text-muted">{props.activePreset.credentialHint}</span>
              </div>
              <Input
                value={props.editBaseUrl}
                placeholder="例如: https://generativelanguage.googleapis.com/v1beta/openai"
                class="rounded-xl font-mono text-xs"
                onInput={e => props.onBaseUrlInput(e.currentTarget.value)}
              />
            </Field>

            {/* 当前生效的 API 配置（默认） */}
            <Field
              label="当前生效的 API 配置（默认）"
              description="选择后立即保存到当前存档并载入对应参数。未单独绑定API的角色跟随此配置。"
            >
              <Select
                value={props.apiProfiles.active_id || 'unconfigured'}
                disabled={props.apiBusy || !!props.apiLoadError || props.apiProfiles.profiles.length === 0}
                options={
                  props.apiProfiles.profiles.length
                    ? props.apiProfiles.profiles.map(profile => ({
                        value: profile.id,
                        label: `${profile.name} · ${profile.provider} · ${profile.model} · ${profile.api_key_masked || '无密钥'}`,
                      }))
                    : [{ value: 'unconfigured', label: '请先在上方保存 API 配置' }]
                }
                onValueChange={id => {
                  if (id !== 'unconfigured' && id !== props.apiProfiles.active_id) props.onActivateApi(id)
                }}
              />
            </Field>

            {/* 角色 API 绑定 */}
            <Show when={props.apiProfiles.profiles.length > 0}>
              <div class="space-y-2">
                <span class="text-sm font-medium text-foreground">角色 API 绑定</span>
                <p class="text-xs text-muted">单独绑定优先于默认配置；选择“跟随默认”后随上方生效配置切换。</p>
                <div class="grid gap-3 md:grid-cols-2">
                  <For each={props.characters}>
                    {c => (
                      <Field label={`${c.char_name}的API`}>
                        <Select
                          value={props.apiProfiles.routes[String(c.char_id)] || 'default'}
                          disabled={props.apiBusy}
                          options={routeOptions()}
                          onValueChange={id => props.onRouteChar(c.char_id, id)}
                        />
                      </Field>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* 模型名称与快捷候选 Chips */}
            <div class="space-y-1.5">
              <Field label="接口协议">
                <Select
                  value={props.editType}
                  options={[
                    { value: 'openai', label: 'OpenAI 兼容' },
                    { value: 'anthropic', label: 'Anthropic' },
                    { value: 'gemini', label: 'Gemini' },
                  ]}
                  onValueChange={props.onTypeInput}
                />
              </Field>
              <Field label="模型名称 (Model Identifier)">
                <Input
                  value={props.editModel}
                  placeholder="例如: gemini-3.8-flash / gpt-5.6 / deepseek-flash / claude-sonnet-5"
                  class="rounded-xl font-mono text-xs"
                  onInput={e => props.onModelInput(e.currentTarget.value)}
                />
              </Field>
              <div class="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={props.isSyncingModels} onClick={props.onSyncModels}>
                  {props.isSyncingModels ? '同步中…' : '从已保存的 API 同步模型'}
                </Button>
                <Button size="sm" variant="secondary" onClick={props.onResetModels}>
                  恢复默认模型池
                </Button>
              </div>
              <div class="flex gap-2">
                <Input aria-label="添加模型 ID" value={newModel()} onInput={e => setNewModel(e.currentTarget.value)} />
                <Button
                  size="sm"
                  disabled={!newModel().trim()}
                  onClick={() => {
                    props.onAddModel(newModel().trim())
                    setNewModel('')
                  }}
                >
                  添加模型
                </Button>
              </div>
              <Show when={props.modelPool.length > 0}>
                <div class="space-y-1.5 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="text-[11px] font-medium text-muted">模型池 ({props.modelPool.length} 款):</span>
                    <Show when={props.modelPool.length > 6}>
                      <div class="relative flex items-center">
                        <Search class="pointer-events-none absolute left-1.5 size-3 text-muted" />
                        <input
                          type="text"
                          value={modelSearch()}
                          onInput={e => setModelSearch(e.currentTarget.value)}
                          placeholder="筛选型号..."
                          class="w-28 rounded-md border border-separator/70 bg-surface-secondary/80 py-0.5 pl-5 pr-2 font-mono text-[11px] text-foreground placeholder:text-muted/60 outline-none focus:border-accent"
                        />
                      </div>
                    </Show>
                  </div>

                  <div class="custom-scrollbar flex max-h-[160px] flex-wrap items-center gap-1.5 overflow-y-auto pr-0.5">
                    <For each={candidateModels()}>
                      {m => (
                        <div class="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => props.onModelInput(m)}
                            class={cn(
                              'flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-xs',
                              props.editModel === m
                                ? 'border-accent bg-accent font-semibold text-accent-foreground shadow-xs'
                                : 'border-separator/80 bg-surface-secondary/60 text-muted hover:border-accent/40 hover:text-foreground',
                            )}
                          >
                            <ProviderLogo provider={props.activePreset.id} model={m} class="size-3.5" />
                            <span>{m}</span>
                            <Show when={m === 'gpt-5.6'}>
                              <span
                                class={cn(
                                  'rounded px-1 py-0.2 font-sans text-[9px] tracking-tight',
                                  props.editModel === m
                                    ? 'bg-accent-foreground/20 font-bold text-accent-foreground'
                                    : 'bg-emerald-500/15 font-medium text-emerald-500',
                                )}
                              >
                                → sol
                              </span>
                            </Show>
                          </button>
                          <IconButton size="sm" label={`移除模型 ${m}`} onClick={() => props.onRemoveModel(m)}>
                            <X class="size-3.5" />
                          </IconButton>
                        </div>
                      )}
                    </For>
                    <Show when={modelSearch().trim() && candidateModels().length === 0}>
                      <span class="py-1 text-[11px] italic text-muted/70">未匹配到该型号</span>
                    </Show>
                  </div>
                </div>
              </Show>
            </div>

            {/* 超时时限 */}
            <Field
              label="请求超时时限 (Timeout Seconds)"
              description="网络等待超时时间，推荐 20~60 秒，复杂深度推理或本地慢速硬件可适当调大。"
            >
              <div class="mb-1 flex justify-end">
                <span class="font-mono text-[11px] text-muted">{props.editTimeout} 秒</span>
              </div>
              <Input
                type="number"
                value={props.editTimeout}
                placeholder="30"
                class="rounded-xl font-mono text-xs"
                onInput={e => props.onTimeoutInput(e.currentTarget.value)}
              />
            </Field>
          </Card>
        </div>

        {/* 右侧 5 列：高级推理调优与实时诊断控制台 */}
        <div class="space-y-4 lg:col-span-5">
          {/* 卡片 1: 推理调优参数 */}
          <Card class="flex flex-col space-y-4 overflow-hidden rounded-2xl p-5 shadow-none">
            <div class="flex items-center gap-2.5 border-b border-separator/60 pb-3">
              <div class="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">
                <Sparkles class="size-4" />
              </div>
              <div>
                <h3 class="text-sm font-semibold tracking-tight">模型推理参数微调</h3>
                <p class="text-xs text-muted">精细控制生成风格、发散度与上下文深度</p>
              </div>
            </div>

            <Field label="上下文窗口 Token">
              <Input
                type="number"
                min="2048"
                max="2000000"
                value={props.editContextWindow}
                onInput={e => props.onContextWindowInput(e.currentTarget.value)}
              />
            </Field>
            <div class="flex items-center gap-2 text-xs">
              <Checkbox
                label="支持图片输入"
                checked={props.editSupportsVision}
                onCheckedChange={props.onSupportsVisionInput}
              />
              <span>支持图片输入</span>
            </div>
            <Field label="默认思考模式">
              <ThinkingSelect
                value={props.editThinking}
                disabled={props.editType !== 'openai'}
                defaultLabel="沿用服务默认"
                onChange={props.onThinkingInput}
              />
            </Field>

            {/* 温度 */}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-foreground">温度系数 (Temperature)</span>
                <span class="font-mono text-xs font-bold text-accent">{props.editTemp}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={props.editTemp}
                onInput={e => props.onTempInput(e.currentTarget.value)}
                class="w-full cursor-pointer accent-accent"
              />
              <div class="flex justify-between text-[10px] text-muted">
                <span>0.1 (严谨严肃)</span>
                <span class="font-semibold text-foreground">0.7 (角色平衡·推荐)</span>
                <span>1.3 (创意脑洞)</span>
              </div>
            </div>

            {/* 最大输出 Token */}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-foreground">最大生成 Token (Max Tokens)</span>
                <span class="font-mono text-xs font-bold text-foreground">{props.editMaxTokens}</span>
              </div>
              <input
                type="range"
                min="256"
                max="4096"
                step="128"
                value={props.editMaxTokens}
                onInput={e => props.onMaxTokensInput(e.currentTarget.value)}
                class="w-full cursor-pointer accent-accent"
              />
              <div class="flex justify-between text-[10px] text-muted">
                <span>256 (短语速答)</span>
                <span>1024 (标准对话)</span>
                <span>4096 (长篇叙事)</span>
              </div>
            </div>

            {/* 上下文记忆携带轮数 */}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-foreground">记忆轮数 (Context Turns)</span>
                <span class="font-mono text-xs font-bold text-foreground">{props.editMaxHistoryTurns} 轮</span>
              </div>
              <input
                type="range"
                min="2"
                max="30"
                step="2"
                value={props.editMaxHistoryTurns}
                onInput={e => props.onMaxHistoryTurnsInput(e.currentTarget.value)}
                class="w-full cursor-pointer accent-accent"
              />
              <p class="text-[11px] text-muted">
                限制会话携带的历史消息条数，防止上下文无限累积导致响应减慢与 Token 费用骤增。
              </p>
            </div>

            {/* 系统级沉浸提示词前缀 */}
            <div class="space-y-1">
              <span class="text-xs font-medium text-foreground">系统全局前缀提示词 (System Prefix)</span>
              <TextArea
                rows={2}
                value={props.editSystemPrefix}
                placeholder="你正在与《深空之眼》的管理员进行游戏内私聊..."
                class="rounded-xl font-mono"
                onInput={e => props.onSystemPrefixInput(e.currentTarget.value)}
              />
              <p class="text-[10px] text-muted">
                前置注入每位修正者人设之前，强制约束输出简明口语化，杜绝代码块与 AI 身份泄露。
              </p>
            </div>
          </Card>

          {/* 卡片 2: 连通性诊断与极速试聊控制台 */}
          <Card class="flex flex-col space-y-4 overflow-hidden rounded-2xl p-5 shadow-none">
            <div class="flex items-center justify-between border-b border-separator/60 pb-3">
              <div class="flex items-center gap-2.5">
                <div class="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Activity class="size-4" />
                </div>
                <div>
                  <h3 class="text-sm font-semibold tracking-tight">连通诊断与极速试聊</h3>
                  <p class="text-xs text-muted">检测网络可用性与握手延迟，支持原地免切换试聊</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                class="rounded-xl text-xs"
                disabled={props.isTestingConn}
                onClick={props.onTestConnection}
              >
                <RefreshCw class={cn('size-3.5', props.isTestingConn && 'animate-spin')} />
                {props.isTestingConn ? '探测中...' : '测试连通性'}
              </Button>
            </div>

            {/* 探测结果卡片 */}
            <Show
              when={props.connResult}
              fallback={
                <div class="rounded-xl border border-dashed border-separator/70 bg-surface-secondary/20 p-3 text-center text-xs text-muted">
                  点击上方「测试连通性」发起端点握手并检测响应延迟
                </div>
              }
            >
              <div
                class={cn(
                  'space-y-1.5 rounded-xl border p-3.5 text-xs',
                  props.connResult!.success
                    ? 'border-success/40 bg-success-soft/60 text-success'
                    : 'border-danger/40 bg-danger-soft/60 text-danger',
                )}
              >
                <div class="flex items-center justify-between font-semibold">
                  <div class="flex items-center gap-2">
                    <Show when={props.connResult!.success} fallback={<AlertTriangle class="size-4 shrink-0" />}>
                      <CheckCircle2 class="size-4 shrink-0" />
                    </Show>
                    <span>{props.connResult!.success ? '端点握手成功 (HTTP 200 OK)' : '连通探测失败'}</span>
                  </div>
                  <Show when={props.connResult!.latency_ms !== undefined}>
                    <span class="font-mono text-[11px]">延迟: {props.connResult!.latency_ms} ms</span>
                  </Show>
                </div>
                <p class="text-[11px] opacity-90">{props.connResult!.msg}</p>
                <Show when={props.connResult!.error}>
                  <p class="mt-1 break-all rounded-lg bg-danger/10 p-1.5 font-mono text-[10px] text-danger/80">
                    {props.connResult!.error}
                  </p>
                </Show>
              </div>
            </Show>

            {/* 极速试聊小沙盒 */}
            <div class="space-y-2 border-t border-separator/60 pt-2">
              <div class="flex items-center justify-between text-xs">
                <span class="flex items-center gap-1.5 font-medium text-foreground">
                  <Bot class="size-3.5 text-accent" />
                  独立模型试聊
                </span>
                <span class="text-[10px] text-muted">使用已保存的 API，不写入角色会话</span>
              </div>

              <Field label="本次试聊思考模式">
                <ThinkingSelect
                  value={props.testThinking}
                  disabled={props.editingConfig?.type !== 'openai'}
                  defaultLabel="沿用档案"
                  onChange={props.onTestThinkingInput}
                />
              </Field>

              <div class="flex items-center gap-2">
                <input
                  type="text"
                  value={props.testChatInput}
                  onInput={e => props.onTestChatInput(e.currentTarget.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
                      e.preventDefault()
                      props.onTestChatSend()
                    }
                  }}
                  placeholder="输入测试问候，如：海拉，今天忙不忙？"
                  disabled={props.isTestChatSending}
                  class="flex-1 rounded-xl border border-separator bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-accent"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  class="shrink-0 rounded-xl px-3 text-xs"
                  disabled={props.isTestChatSending || !props.selectedApi || !props.testChatInput.trim()}
                  onClick={props.onTestChatSend}
                >
                  <Send class={cn('size-3.5', props.isTestChatSending && 'animate-spin')} />
                  {props.isTestChatSending ? '生成中...' : '试聊'}
                </Button>
              </div>

              <Show when={props.testChatReply}>
                <div class="space-y-1 rounded-xl border border-separator/70 bg-surface-secondary/40 p-3 text-xs">
                  <div class="flex items-center justify-between text-[10px] text-muted">
                    <span>管理员: "{props.testChatReply!.query}"</span>
                    <Show when={props.testChatReply!.latency_ms}>
                      <span class="font-mono">{props.testChatReply!.latency_ms}ms</span>
                    </Show>
                  </div>
                  <div class="select-text font-medium text-foreground">
                    <span class="font-semibold text-accent">模型:</span> {props.testChatReply!.reply}
                  </div>
                </div>
              </Show>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function PresetCard(props: { preset: ProviderPreset; selected: boolean; onSelect: () => void }) {
  return (
    <div
      onClick={() => props.onSelect()}
      class={cn(
        'group flex cursor-pointer flex-col justify-between gap-1 rounded-xl border p-2.5',
        props.selected
          ? 'border-accent bg-accent-soft/40 shadow-xs'
          : 'border-separator/80 bg-surface-secondary/30 hover:border-accent/40 hover:bg-surface-secondary/60',
      )}
    >
      <div class="flex items-center justify-between">
        <span class={cn('truncate text-xs font-semibold', props.selected ? 'text-accent' : 'text-foreground')}>
          {props.preset.name}
        </span>
        <span
          class={cn(
            'ml-1 shrink-0 rounded px-1.5 py-0.2 font-mono text-[9px]',
            props.selected ? 'bg-accent font-bold text-accent-foreground' : 'bg-muted/20 text-muted',
          )}
        >
          {props.preset.badge}
        </span>
      </div>
      <p class="line-clamp-1 text-[10px] text-muted">{props.preset.hint}</p>
    </div>
  )
}
