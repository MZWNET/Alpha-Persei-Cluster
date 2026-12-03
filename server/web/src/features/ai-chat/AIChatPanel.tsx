import type {
  ApiProfile,
  ApiProfiles,
  AIChatConfigData,
  AIChatContextData,
  AIChatUsage,
  AIChatActivity,
  AIChatReplyData,
  ChatStickerItem,
  CalendarData,
  CharacterItem,
  ChatHistoryMessage,
  LeaderboardItem,
  LeaderboardsData,
} from '../../api/aiChat'
import type { ConnectionResult, TestChatReply } from './ConfigView'
import { Bot, SlidersHorizontal } from '@lucide/solid'
import { Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js'
import {
  clearAIChatHistory,
  compactAIChatContext,
  fetchAIChatCalendar,
  fetchAIChatActivity,
  fetchAIChatCharacters,
  fetchAIChatConfig,
  fetchAIChatContext,
  fetchAIChatStickers,
  fetchApiModels,
  fetchAIChatHistory,
  fetchAIChatLeaderboards,
  fetchApiProfiles,
  refreshAIChatLeaderboards,
  markAIChatActivityRead,
  sendAIChatMessage,
  sendAIChatSticker,
  testAIChatPlainReply,
  testAIChatConnection,
  triggerAIChatGreeting,
  updateAIChatGreetingSettings,
  updateAIChatPersona,
  updateApiProfiles,
} from '../../api/aiChat'
import { useToast } from '../../components/feedback/Toast'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { ChatView } from './ChatView'
import { ConfigView } from './ConfigView'
import { PersonaDialog } from './PersonaDialog'
import { providerPresets } from './providerPresets'

function readParams(): URLSearchParams {
  const searchStr = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : window.location.search
  try {
    return new URLSearchParams(searchStr)
  } catch {
    return new URLSearchParams()
  }
}

export default function AIChatPanel() {
  const server = useServer()
  const toast = useToast()

  // 顶层分段工作台 Tab 状态 ('chat' | 'config')
  const [activeTab, setActiveTab] = createSignal<'chat' | 'config'>(() => {
    if (typeof window !== 'undefined') {
      const params = readParams()
      if (
        params.get('openConfig') === '1' ||
        params.get('tab') === 'config' ||
        window.location.hash.includes('openConfig=1') ||
        window.location.hash.includes('tab=config')
      ) {
        return 'config'
      }
    }
    return 'chat'
  })

  // 数据状态
  const [characters, setCharacters] = createSignal<CharacterItem[]>([])
  const [selectedChar, setSelectedChar] = createSignal<CharacterItem | null>(null)
  const [calendar, setCalendar] = createSignal<CalendarData | null>(null)
  const [modelConfig, setModelConfig] = createSignal<AIChatConfigData | null>(null)
  const [loadError, setLoadError] = createSignal('')
  const [messages, setMessages] = createSignal<ChatHistoryMessage[]>([])
  const [stickers, setStickers] = createSignal<ChatStickerItem[]>([])
  const [context, setContext] = createSignal<AIChatContextData | null>(null)
  const [usage, setUsage] = createSignal<AIChatUsage | null>(null)
  const [activity, setActivity] = createSignal<AIChatActivity['characters']>([])
  const [isCompacting, setIsCompacting] = createSignal(false)
  const [chatThinking, setChatThinking] = createSignal<boolean | null>(null)
  const [testThinking, setTestThinking] = createSignal<boolean | null>(null)
  const [inputText, setInputText] = createSignal('')
  const [isSending, setIsSending] = createSignal(false)
  const [isRefreshing, setIsRefreshing] = createSignal(false)
  const [isTriggeringGreeting, setIsTriggeringGreeting] = createSignal(false)

  // 模态弹窗状态（保留人设调优弹窗，配置弹窗已全面升级为原生 Tab）
  const [isPersonaModalOpen, setIsPersonaModalOpen] = createSignal(() => {
    if (typeof window !== 'undefined') {
      const params = readParams()
      return params.get('openPersona') === '1' || window.location.hash.includes('openPersona=1')
    }
    return false
  })
  const [isClearModalOpen, setIsClearModalOpen] = createSignal(false)
  const [isClearing, setIsClearing] = createSignal(false)

  // 连通性测试与诊断状态
  const [isTestingConn, setIsTestingConn] = createSignal(false)
  const [connResult, setConnResult] = createSignal<ConnectionResult | null>(null)

  // 极速试聊测试小沙盒状态
  const [testChatInput, setTestChatInput] = createSignal('')
  const [isTestChatSending, setIsTestChatSending] = createSignal(false)
  const [testChatReply, setTestChatReply] = createSignal<TestChatReply | null>(null)

  // 模型配置表单状态
  const [editProvider, setEditProvider] = createSignal('')
  const [apiProfiles, setApiProfiles] = createSignal<ApiProfiles>({
    storage: 'database',
    active_id: '',
    profiles: [],
    routes: {},
  })
  const [selectedApi, setSelectedApi] = createSignal('')
  const [apiName, setApiName] = createSignal('默认API')
  const [apiBusy, setApiBusy] = createSignal(false)
  const [apiLoadError, setApiLoadError] = createSignal('')
  const [editModel, setEditModel] = createSignal('')
  const [editBaseUrl, setEditBaseUrl] = createSignal('')
  const [editApiKey, setEditApiKey] = createSignal('')
  const [showApiKey, setShowApiKey] = createSignal(false)
  const [editTimeout, setEditTimeout] = createSignal('')
  const [editMaxTokens, setEditMaxTokens] = createSignal('')
  const [editTemp, setEditTemp] = createSignal('')
  const [editMaxHistoryTurns, setEditMaxHistoryTurns] = createSignal('')
  const [editSystemPrefix, setEditSystemPrefix] = createSignal('')
  const [editType, setEditType] = createSignal('openai')
  const [editContextWindow, setEditContextWindow] = createSignal('16384')
  const [editSupportsVision, setEditSupportsVision] = createSignal(false)
  const [editThinking, setEditThinking] = createSignal<boolean | null>(null)
  const [modelPool, setModelPool] = createSignal<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('aichat_model_pool') || '{}') as Record<string, string[]>
    } catch {
      return {}
    }
  })
  const [isSyncingModels, setIsSyncingModels] = createSignal(false)
  const poolModels = () =>
    modelPool()[editProvider()] ?? providerPresets.find(p => p.id === editProvider())?.candidateModels ?? []
  const updatePool = (provider: string, models: string[]) => {
    setModelPool(previous => {
      const next = { ...previous, [provider]: [...new Set(models)] }
      localStorage.setItem('aichat_model_pool', JSON.stringify(next))
      return next
    })
  }

  // 第三方客观大模型能力排行榜状态
  const [leaderboardsData, setLeaderboardsData] = createSignal<LeaderboardsData | null>(null)
  const [activeLeaderboardSourceId, setActiveLeaderboardSourceId] = createSignal(() => {
    return readParams().get('source') || 'eqbench_creative'
  })
  const [isRefreshingLeaderboard, setIsRefreshingLeaderboard] = createSignal(false)
  const [leaderboardErrors, setLeaderboardErrors] = createSignal<string[]>([])

  // 人设编辑表单
  const [editingChar, setEditingChar] = createSignal<CharacterItem | null>(null)
  const [editCharName, setEditCharName] = createSignal('')
  const [editSign, setEditSign] = createSignal('')
  const [editLocation, setEditLocation] = createSignal('')
  const [editGreetingMsg, setEditGreetingMsg] = createSignal('')
  const [editSystemPrompt, setEditSystemPrompt] = createSignal('')

  const captureScope = () => {
    const uid = server.activeUid()
    const save = server.selectedSave()
    return { uid, isCurrent: () => server.activeUid() === uid && server.selectedSave() === save }
  }

  const routedProfile = (charId: number) => {
    const profiles = apiProfiles()
    return profiles.profiles.find(profile => profile.id === (profiles.routes[String(charId)] || profiles.active_id))
  }
  const selectedRoutedProfile = createMemo(() => {
    const char = selectedChar()
    return char ? routedProfile(char.char_id) : undefined
  })

  const replyMessage = (data: AIChatReplyData, charId: number): ChatHistoryMessage => {
    const { reply, mail_records, tool_trace, ...metadata } = data
    return {
      ...metadata,
      ...(mail_records !== undefined ? { mail_records } : {}),
      ...(tool_trace !== undefined ? { tool_trace } : {}),
      id: Date.now() + 1,
      char_id: charId,
      role: 'assistant',
      content: reply || data.content || '',
      timestamp: Math.floor(Date.now() / 1000),
      model: data.model || modelConfig()?.model || '',
    }
  }

  const loadHistory = async (charId: number) => {
    const { uid, isCurrent } = captureScope()
    try {
      const res = await fetchAIChatHistory(charId, 50, uid)
      if (!isCurrent() || selectedChar()?.char_id !== charId) return
      let list: ChatHistoryMessage[] | undefined
      if (res?.data && typeof res.data === 'object') {
        if ('messages' in res.data && Array.isArray(res.data.messages)) {
          list = res.data.messages
        } else if ('history' in res.data && Array.isArray(res.data.history)) {
          list = res.data.history
        }
      }
      if (res.code === 0 && Array.isArray(list)) {
        setMessages(list)
        const through = Math.max(0, ...list.map(message => message.proactive_message_id ?? 0))
        if (through) {
          void markAIChatActivityRead(charId, through, uid)
            .then(marked => {
              if (isCurrent()) setActivity(marked.data.characters)
            })
            .catch(error => toast('warning', errorMessage(error, '更新已读状态失败')))
        }
      }
    } catch (error) {
      setMessages([])
      toast('warning', errorMessage(error, '读取服务端会话历史失败'))
    }
  }

  const loadContext = async (charId: number) => {
    const { uid, isCurrent } = captureScope()
    try {
      const res = await fetchAIChatContext(charId, uid)
      if (isCurrent() && selectedChar()?.char_id === charId) setContext(res.data)
    } catch (error) {
      toast('warning', errorMessage(error, '读取上下文失败'))
    }
  }

  const handleCompact = async () => {
    const char = selectedChar()
    if (!char || isCompacting() || isSending()) return
    const { uid, isCurrent } = captureScope()
    setIsCompacting(true)
    try {
      const res = await compactAIChatContext(char.char_id, uid)
      if (isCurrent() && selectedChar()?.char_id === char.char_id) {
        setContext(res.data)
        toast('success', '上下文压缩完成')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '上下文压缩失败'))
    } finally {
      setIsCompacting(false)
    }
  }

  // 数据加载
  const loadAllData = async () => {
    const { uid, isCurrent } = captureScope()
    setIsRefreshing(true)
    setLoadError('')
    try {
      void fetchAIChatActivity(uid)
        .then(res => {
          if (isCurrent()) setActivity(res.data.characters)
        })
        .catch(error => toast('warning', errorMessage(error, '读取会话动态失败')))
      void fetchAIChatStickers(uid)
        .then(res => {
          if (isCurrent()) setStickers(res.data.stickers)
        })
        .catch(error => toast('warning', errorMessage(error, '读取表情失败')))
      // 加载排行榜数据
      fetchAIChatLeaderboards()
        .then(lbRes => {
          if (lbRes.code === 0 && lbRes.data) setLeaderboardsData(lbRes.data)
        })
        .catch(error => {
          setLeaderboardErrors([errorMessage(error, '读取排行榜失败')])
        })

      const [charRes, calRes, cfgRes] = await Promise.allSettled([
        fetchAIChatCharacters(uid),
        fetchAIChatCalendar(uid),
        fetchAIChatConfig(),
      ])
      if (!isCurrent()) return
      const failures = [charRes, calRes, cfgRes].flatMap(result =>
        result.status === 'rejected'
          ? [errorMessage(result.reason, '读取聊天数据失败')]
          : result.value.code !== 0
            ? [result.value.msg || '读取聊天数据失败']
            : [],
      )
      setLoadError(failures.join('；'))

      if (charRes.status === 'fulfilled' && charRes.value.code === 0 && charRes.value.data?.characters) {
        setCharacters(charRes.value.data.characters)
        const current =
          charRes.value.data.characters.find(c => c.char_id === selectedChar()?.char_id) ||
          charRes.value.data.characters[0] ||
          null
        setSelectedChar(current)
        if (!current) setMessages([])
      }

      if (calRes.status === 'fulfilled' && calRes.value.code === 0 && calRes.value.data) {
        setCalendar(calRes.value.data)
      }

      if (cfgRes.status === 'fulfilled' && cfgRes.value.code === 0 && cfgRes.value.data) {
        const d = cfgRes.value.data
        setModelConfig(d)
        let targetProvider = d.provider || 'gemini'
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search)
          const hash = window.location.hash
          for (const p of ['openai', 'claude', 'anthropic', 'deepseek', 'gemini', 'ollama', 'custom']) {
            if (params.get('provider') === p || hash.includes(`provider=${p}`)) {
              targetProvider = p === 'claude' ? 'anthropic' : p
              break
            }
          }
        }
        setEditProvider(targetProvider)
        const targetPreset = providerPresets.find(p => p.id === targetProvider)
        if (targetProvider !== d.provider && targetPreset) {
          setEditModel(targetPreset.defaultModel)
          setEditBaseUrl(targetPreset.defaultBaseUrl)
        } else {
          setEditModel(d.model || targetPreset?.defaultModel || 'gemini-3.8-flash')
          setEditBaseUrl(d.base_url || targetPreset?.defaultBaseUrl || '')
        }
        setEditTimeout(String(d.timeout_seconds || 30))
        setEditMaxTokens(String(d.max_tokens || 1024))
        setEditTemp(String(d.temperature || 0.7))
        setEditMaxHistoryTurns(String(d.max_history_turns || 10))
        setEditSystemPrefix(d.system_prefix || '')
        setEditType(providerPresets.find(p => p.id === targetProvider)?.type || 'openai')
        setEditContextWindow(String(d.context_window_tokens ?? 16384))
        setEditSupportsVision(d.supports_vision === true)
        setEditThinking(d.thinking_enabled ?? null)
      }

      const apis = await fetchApiProfiles()
      if (!isCurrent()) return
      if (apis.code !== 0 || !apis.data || !Array.isArray(apis.data.profiles)) {
        throw new Error(apis.msg || '读取存档API配置失败')
      }
      setApiLoadError('')
      setApiProfiles(apis.data)
      setSelectedApi(apis.data.active_id)
      setApiName(apis.data.profiles.find(p => p.id === apis.data.active_id)?.name || '默认API')
      const activeProfile = apis.data.profiles.find(p => p.id === apis.data.active_id)
      if (activeProfile) chooseApi(activeProfile)
      setEditApiKey('')

      const current = selectedChar()
      if (current) {
        const profile = routedProfile(current.char_id)
        setChatThinking(profile?.type === 'openai' ? (profile.thinking_enabled ?? null) : null)
        void loadHistory(current.char_id)
        void loadContext(current.char_id)
      }
    } catch (error) {
      const message = errorMessage(error, '无法读取当前存档的API配置，请刷新重试')
      setApiLoadError(message)
      setLoadError(prev => [prev, message].filter(Boolean).join('；'))
    } finally {
      if (isCurrent()) setIsRefreshing(false)
    }
  }

  const handleSelectChar = (char: CharacterItem) => {
    setSelectedChar(char)
    setContext(null)
    setUsage(null)
    const profile = routedProfile(char.char_id)
    setChatThinking(profile?.type === 'openai' ? (profile.thinking_enabled ?? null) : null)
    void loadHistory(char.char_id)
    void loadContext(char.char_id)
  }

  const handleSend = async (customContent?: string) => {
    const textToSend = customContent || inputText().trim()
    if (textToSend === '/compact') {
      setInputText('')
      void handleCompact()
      return
    }
    const char = selectedChar()
    if (!textToSend || isSending() || isCompacting() || !char) return
    const { uid, isCurrent } = captureScope()

    const tempUserMsg: ChatHistoryMessage = {
      id: Date.now(),
      char_id: char.char_id,
      role: 'user',
      content: textToSend,
      timestamp: Math.floor(Date.now() / 1000),
    }

    setMessages(prev => [...prev, tempUserMsg])
    if (!customContent) setInputText('')
    setIsSending(true)

    try {
      const res = await sendAIChatMessage(char.char_id, textToSend, uid, chatThinking())
      if (!isCurrent() || selectedChar()?.char_id !== char.char_id) return
      if (res.code === 0 && res.data) {
        const assistantMsg = replyMessage(res.data, char.char_id)
        setMessages(prev => [...prev, assistantMsg])
        setUsage(res.data.usage ?? null)
        void loadContext(char.char_id)
      } else {
        toast('warning', res.msg || '大模型回复生成失败，请检查端点配置')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '网络连接超时，大模型未响应'))
    } finally {
      setIsSending(false)
    }
  }

  const handleSticker = async (sticker: ChatStickerItem) => {
    const char = selectedChar()
    if (!char || isSending() || isCompacting()) return
    const { uid, isCurrent } = captureScope()
    setIsSending(true)
    try {
      const res = await sendAIChatSticker(char.char_id, sticker.id, uid, chatThinking())
      if (isCurrent() && selectedChar()?.char_id === char.char_id) {
        setMessages(previous => [
          ...previous,
          {
            id: Date.now(),
            char_id: char.char_id,
            role: 'user',
            content: `[表情: ${sticker.name}]`,
            message_type: 2,
            sticker_id: sticker.id,
            sticker_name: sticker.name,
            sticker_icon_url: sticker.icon_url,
            timestamp: Math.floor(Date.now() / 1000),
          },
          replyMessage(res.data, char.char_id),
        ])
        setUsage(res.data.usage ?? null)
        void loadContext(char.char_id)
      }
    } catch (error) {
      toast('warning', errorMessage(error, '发送表情失败'))
    } finally {
      setIsSending(false)
    }
  }

  const handleConfirmClear = async () => {
    const char = selectedChar()
    if (!char) return
    setIsClearing(true)
    try {
      const res = await clearAIChatHistory(char.char_id, server.activeUid())
      if (res.code === 0) {
        setMessages([])
        setIsClearModalOpen(false)
        toast('success', `已成功清空与【${char.char_name}】的服务端会话记忆`)
        void loadAllData()
      } else {
        toast('warning', res.msg || '清空历史失败')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '清空历史失败'))
    } finally {
      setIsClearing(false)
    }
  }

  const handleUpdateGreeting = async (charId: number, mode: 'all' | 'holiday' | 'birthday' | 'none') => {
    try {
      const res = await updateAIChatGreetingSettings(charId, mode, server.activeUid())
      if (res.code === 0) {
        setCharacters(prev => prev.map(c => (c.char_id === charId ? { ...c, greeting_mode: mode } : c)))
        toast('success', '问候触发策略已更新')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '更新问候策略失败'))
    }
  }

  const handleOpenPersona = (char: CharacterItem) => {
    setEditingChar(char)
    setEditCharName(char.char_name)
    setEditSign(char.sign || '')
    setEditLocation(char.ip_location || char.location || '')
    setEditGreetingMsg(char.greeting_msg || '')
    setEditSystemPrompt(char.system_prompt || '')
    setIsPersonaModalOpen(true)
  }

  const handleSavePersona = async () => {
    const editing = editingChar()
    if (!editing) return
    try {
      const res = await updateAIChatPersona({
        char_id: editing.char_id,
        char_name: editCharName(),
        sign: editSign(),
        ip_location: editLocation(),
        greeting_msg: editGreetingMsg(),
        system_prompt: editSystemPrompt(),
      })
      if (res.code === 0) {
        setCharacters(prev =>
          prev.map(c =>
            c.char_id === editing.char_id
              ? {
                  ...c,
                  char_name: editCharName(),
                  name: editCharName(),
                  sign: editSign(),
                  ip_location: editLocation(),
                  location: editLocation(),
                  greeting_msg: editGreetingMsg(),
                  system_prompt: editSystemPrompt(),
                }
              : c,
          ),
        )
        const selected = selectedChar()
        if (selected?.char_id === editing.char_id) {
          setSelectedChar({
            ...selected,
            char_name: editCharName(),
            name: editCharName(),
            sign: editSign(),
            ip_location: editLocation(),
            location: editLocation(),
            greeting_msg: editGreetingMsg(),
            system_prompt: editSystemPrompt(),
          })
        }
        setIsPersonaModalOpen(false)
        toast('success', `修正者「${editCharName()}」人设已更新`)
      }
    } catch (error) {
      toast('warning', errorMessage(error, '保存修正者人设失败'))
    }
  }

  const handleTriggerGreetingAction = async () => {
    setIsTriggeringGreeting(true)
    try {
      const res = await triggerAIChatGreeting(server.activeUid())
      const data = res.data
      let mailsCount: number | undefined
      if (data && typeof data === 'object' && 'generated_mails_count' in data) {
        const value = (data as Record<string, unknown>)['generated_mails_count']
        if (typeof value === 'number') mailsCount = value
      }
      if (res.code === 0 && data) {
        toast('success', `全服问候派发成功！生成 ${mailsCount} 封专属节日/生日信件并送达收件箱`)
      } else {
        toast('warning', res.msg || '问候触发未产生新邮件（可能今日已下发或无符合条件角色）')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '触发节日问候调度异常'))
    } finally {
      setIsTriggeringGreeting(false)
    }
  }

  // 服务商预设切换
  const handleSelectPreset = (preset: (typeof providerPresets)[number]) => {
    if (preset.id !== editProvider()) setEditApiKey('')
    setEditProvider(preset.id)
    setEditType(preset.type)
    setEditSupportsVision(false)
    setEditThinking(null)
    if (preset.defaultBaseUrl) {
      setEditBaseUrl(preset.defaultBaseUrl)
    }
    if (preset.defaultModel) {
      setEditModel(preset.defaultModel)
    }
  }

  // 连通性测试探针
  const handleTestConnAction = async () => {
    const saved = apiProfiles().profiles.find(p => p.id === selectedApi())
    if (
      !saved ||
      saved.provider !== editProvider() ||
      saved.model !== editModel() ||
      saved.base_url !== editBaseUrl() ||
      editApiKey().trim()
    ) {
      toast('warning', '请先保存当前API配置，再测试连接')
      return
    }
    setIsTestingConn(true)
    setConnResult(null)
    try {
      const res = await testAIChatConnection(editProvider(), selectedApi() || undefined)
      if (res.code === 0 && res.data) {
        setConnResult({
          success: res.data.success,
          ...(res.data.latency_ms !== undefined ? { latency_ms: res.data.latency_ms } : {}),
          msg: res.data.reply ? `端点握手成功 · Echo 回显: "${res.data.reply}"` : '连接探测成功 (HTTP 200 OK)',
          ...(res.data.error !== undefined ? { error: res.data.error } : {}),
          ...(res.data.model !== undefined ? { model: res.data.model } : {}),
          ...(res.data.provider !== undefined ? { provider: res.data.provider } : {}),
        })
        if (res.data.success) {
          toast('success', `端点探测成功，响应耗时 ${res.data.latency_ms} ms`)
        } else {
          toast('warning', `端点诊断未通过: ${res.data.error || '无法连通'}`)
        }
      } else {
        setConnResult({ success: false, msg: res.msg || '连通性测试未响应' })
        toast('warning', res.msg || '连通性测试未响应')
      }
    } catch (error) {
      setConnResult({ success: false, msg: errorMessage(error, '网络请求失败') })
      toast('warning', '网络请求异常，无法完成诊断')
    } finally {
      setIsTestingConn(false)
    }
  }

  // 刷新排行榜实时网络数据
  const handleRefreshLeaderboards = async () => {
    setIsRefreshingLeaderboard(true)
    try {
      const res = await refreshAIChatLeaderboards()
      if (res.code === 0 && res.data?.data) {
        setLeaderboardsData(res.data.data)
        setLeaderboardErrors(res.data.errors || [])
        if (!res.data.success) {
          toast('warning', '本次未获取到新数据，保留原有缓存')
        } else if (res.data.errors?.length) {
          toast('warning', `已更新 ${res.data.updated_sources} 个来源，部分来源未完成`)
        } else {
          toast('success', `已更新 ${res.data.updated_sources} 个来源`)
        }
      } else {
        setLeaderboardErrors([res.msg || '排行榜刷新失败'])
        toast('warning', res.msg || '排行榜刷新失败')
      }
    } catch {
      setLeaderboardErrors(['请求失败，当前展示内容保持不变'])
      toast('warning', '请求失败，当前展示内容保持不变')
    } finally {
      setIsRefreshingLeaderboard(false)
    }
  }

  // 从排行榜装配选中的大模型
  const handleApplyLeaderboardModel = (item: LeaderboardItem) => {
    const known = new Map(providerPresets.map(p => [p.id, p]))
    const prov = known.has(item.provider) ? item.provider : 'custom'

    setEditProvider(prov)
    const targetPreset = providerPresets.find(p => p.id === prov)
    setEditType(targetPreset?.type || 'openai')
    setEditSupportsVision(false)
    setEditThinking(null)
    if (targetPreset?.defaultBaseUrl) {
      setEditBaseUrl(targetPreset.defaultBaseUrl)
    }
    const targetModel = item.model.toLowerCase() === 'ox-alpha' ? 'glm-5.3-flash' : item.model
    setEditModel(targetModel)
    updatePool(prov, [...(modelPool()[prov] ?? targetPreset?.candidateModels ?? []), targetModel])

    // 锚点平滑滚动至上方推理引擎工作台
    const anchor = document.getElementById('llm-config-section')
    if (anchor) {
      anchor.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    toast('success', `已装配 [${item.model}]，厂商与端点已自动对齐！`)
  }

  const handleTestChatSend = async () => {
    const q = testChatInput().trim()
    if (!selectedApi() || !q || isTestChatSending()) return
    setIsTestChatSending(true)
    try {
      const res = await testAIChatPlainReply(selectedApi(), q, testThinking())
      if (res.code === 0 && res.data) {
        setTestChatReply({
          query: q,
          reply: res.data.reply,
          ...(res.data.latency_ms !== undefined ? { latency_ms: res.data.latency_ms } : {}),
        })
        setTestChatInput('')
        toast('success', '试聊回复成功生成！')
      } else {
        toast('warning', res.msg || '试聊请求失败')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '试聊请求异常'))
    } finally {
      setIsTestChatSending(false)
    }
  }

  // 保存模型配置
  const handleSaveModelAction = async () => {
    if (apiBusy()) return
    const contextWindow = Number(editContextWindow())
    if (!Number.isSafeInteger(contextWindow) || contextWindow < 2048 || contextWindow > 2000000) {
      toast('warning', '上下文窗口须为 2,048 至 2,000,000 的整数')
      return
    }
    const timeout = Number(editTimeout())
    if (!/^\d+$/.test(editTimeout().trim()) || !Number.isSafeInteger(timeout) || timeout < 1) {
      toast('warning', '模型等待时间须为正整数秒')
      return
    }
    setApiBusy(true)
    try {
      const payload: Record<string, unknown> = {
        name: apiName(),
        ...(selectedApi() ? { id: selectedApi() } : {}),
        provider: editProvider(),
        type: editType(),
        model: editModel(),
        base_url: editBaseUrl(),
        timeout_seconds: timeout,
        max_tokens: Number.parseInt(editMaxTokens()) || 1024,
        temperature: Number(editTemp()),
        max_history_turns: Number.parseInt(editMaxHistoryTurns()) || 10,
        context_window_tokens: contextWindow,
        supports_vision: editSupportsVision(),
        thinking_enabled: editType() === 'openai' ? editThinking() : null,
        system_prefix: editSystemPrefix(),
      }
      if (editApiKey().trim()) {
        payload['api_key'] = editApiKey().trim()
      }
      const res = await updateApiProfiles(payload)
      if (res.code !== 0 || !res.data || !Array.isArray(res.data.profiles)) {
        throw new Error(res.msg || 'API配置保存失败')
      }
      setApiLoadError('')
      if (res.data) {
        setApiProfiles(res.data)
        const saved =
          res.data.profiles.find(p => p.id === selectedApi()) || res.data.profiles[res.data.profiles.length - 1]
        if (saved) setSelectedApi(saved.id)
        const current = res.data.profiles.find(p => p.id === res.data.active_id)
        if (current) setModelConfig(current)
      }
      if (res.code === 0) {
        updatePool(editProvider(), [...poolModels(), editModel()])
        setEditApiKey('')
        toast('success', 'API配置已保存到当前存档')
      }
    } catch (error) {
      toast('warning', errorMessage(error, '大模型参数保存失败'))
    } finally {
      setApiBusy(false)
    }
  }

  function chooseApi(profile?: ApiProfile) {
    setConnResult(null)
    setTestChatReply(null)
    setSelectedApi(profile?.id || '')
    setApiName(profile?.name || '新API')
    setEditApiKey('')
    setEditProvider(profile?.provider || 'deepseek')
    setEditModel(profile?.model || 'deepseek-flash')
    setEditBaseUrl(profile?.base_url || 'https://api.deepseek.com/v1')
    setEditTimeout(String(profile?.timeout_seconds ?? 30))
    setEditMaxTokens(String(profile?.max_tokens ?? 1000))
    setEditTemp(String(profile?.temperature ?? 0.7))
    setEditMaxHistoryTurns(String(profile?.max_history_turns ?? 10))
    setEditSystemPrefix(profile?.system_prefix ?? modelConfig()?.system_prefix ?? '')
    setEditType(profile?.type || providerPresets.find(p => p.id === profile?.provider)?.type || 'openai')
    setEditContextWindow(String(profile?.context_window_tokens ?? 16384))
    setEditSupportsVision(profile?.supports_vision === true)
    setEditThinking(profile?.thinking_enabled ?? null)
    setTestThinking(profile?.thinking_enabled ?? null)
  }

  const handleSyncModels = async () => {
    const saved = apiProfiles().profiles.find(p => p.id === selectedApi())
    if (!saved || saved.provider !== editProvider() || saved.base_url !== editBaseUrl() || editApiKey().trim()) {
      toast('warning', '请先保存当前 API 配置')
      return
    }
    const save = server.selectedSave()
    setIsSyncingModels(true)
    try {
      const res = await fetchApiModels(saved.id)
      if (server.selectedSave() === save) {
        updatePool(res.data.provider, [...poolModels(), ...res.data.models])
        toast('success', `已同步 ${res.data.models.length} 个模型`)
      }
    } catch (error) {
      toast('warning', errorMessage(error, '读取模型列表失败'))
    } finally {
      setIsSyncingModels(false)
    }
  }

  const apiAction = async (payload: Record<string, unknown>) => {
    if (apiBusy()) return
    setApiBusy(true)
    try {
      const res = await updateApiProfiles(payload)
      if (res.code !== 0 || !res.data || !Array.isArray(res.data.profiles)) {
        throw new Error(res.msg || 'API选择未保存')
      }
      setApiLoadError('')
      setApiProfiles(res.data)
      if (payload['clear_key']) setEditApiKey('')
      const current = res.data.profiles.find(p => p.id === res.data.active_id)
      if (current) setModelConfig(current)
      if (payload['action'] === 'remove' || payload['action'] === 'activate') chooseApi(current)
      toast('success', payload['action'] === 'activate' ? '当前存档默认API已切换，立即生效' : '当前存档API设置已更新')
    } catch (error) {
      toast('warning', errorMessage(error, 'API选择未保存'))
    } finally {
      setApiBusy(false)
    }
  }

  const activeGreetingCount = createMemo(() => characters().filter(c => c && c.greeting_mode !== 'none').length)
  const activePreset = createMemo(
    () => providerPresets.find(p => p.id === editProvider()) || providerPresets[providerPresets.length - 1]!,
  )
  const editingConfig = createMemo(() => apiProfiles().profiles.find(p => p.id === selectedApi()))
  const activeApiConfig = createMemo(() => apiProfiles().profiles.find(p => p.id === apiProfiles().active_id))

  createEffect(
    () => [server.activeUid(), server.selectedSave()] as const,
    () => {
      setMessages([])
      setContext(null)
      setUsage(null)
      setStickers([])
      setActivity([])
      void loadAllData()
    },
  )

  onSettled(() => {
    const timer = window.setInterval(() => {
      const { uid, isCurrent } = captureScope()
      void fetchAIChatActivity(uid)
        .then(res => {
          if (!isCurrent()) return
          setActivity(res.data.characters)
          const current = res.data.characters.find(item => item.char_id === selectedChar()?.char_id)
          if (activeTab() === 'chat' && current && current.proactive_unread > 0) void loadHistory(current.char_id)
        })
        .catch(error => toast('warning', errorMessage(error, '读取会话动态失败')))
    }, 30000)
    return () => window.clearInterval(timer)
  })

  // 数据源兜底：加载完成后若当前来源不存在则回落到第一个来源
  createEffect(
    () => [leaderboardsData(), activeLeaderboardSourceId()] as const,
    ([data, activeId]) => {
      const sources = data?.sources || []
      if (sources.length && !sources.some(s => s.id === activeId)) {
        setActiveLeaderboardSourceId(sources[0]!.id)
      }
    },
  )

  return (
    <div class="space-y-6">
      {/* 顶部标题栏 + 双工作台分段选项卡 */}
      <PageHeader
        title="AI修正者聊天与问候中枢"
        description="基于 100% 离线深空万年历、3 线程安全并发隔离池与大模型人设 Prompt，实现沉浸式即时拟真对话与节日祝福。"
        actions={
          <div class="flex flex-wrap items-center gap-2">
            {/* 顶栏分段页签控制器 */}
            <div class="flex rounded-xl border border-separator/80 bg-surface-secondary/80 p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                class={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium',
                  activeTab() === 'chat'
                    ? 'bg-surface font-semibold text-foreground shadow-xs'
                    : 'text-muted hover:text-foreground',
                )}
              >
                <Bot class="size-4 text-accent" />
                <span>修正者互动与会话</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('config')}
                class={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium',
                  activeTab() === 'config'
                    ? 'bg-surface font-semibold text-foreground shadow-xs'
                    : 'text-muted hover:text-foreground',
                )}
              >
                <SlidersHorizontal class="size-4 text-accent" />
                <span>大模型接入与推理引擎</span>
              </button>
            </div>

            {/* 引擎快速状态胶囊（点击可平滑切入配置页） */}
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              title="点击查看与调优大模型端点"
              class="hidden cursor-pointer items-center gap-1.5 rounded-xl border border-separator/70 bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent/50 hover:text-foreground sm:inline-flex"
            >
              <span class="size-2 animate-pulse rounded-full bg-success" />
              <span class="font-mono font-medium">{modelConfig()?.model || 'LLM Ready'}</span>
              <Show when={connResult()?.latency_ms}>
                <span class="font-mono text-[10px] text-muted">({connResult()!.latency_ms}ms)</span>
              </Show>
            </button>

            {/* 问候派发按钮 */}
            <Button
              size="sm"
              class="gap-1.5 rounded-xl"
              disabled={isTriggeringGreeting()}
              onClick={() => void handleTriggerGreetingAction()}
            >
              触发问候邮件派发
            </Button>
          </div>
        }
      />

      <Show when={loadError()}>
        {error => (
          <div class="rounded-xl border border-warning/40 bg-warning-soft p-4 text-warning-soft-foreground">
            {error()}
          </div>
        )}
      </Show>

      {/* 视图分支 1: 修正者互动与拟真会话 */}
      <Show when={activeTab() === 'chat'}>
        <Show
          when={selectedChar() && calendar()}
          fallback={
            <div class="text-sm text-muted">{isRefreshing() ? '正在加载聊天数据…' : '暂无可用的修正者或日历数据'}</div>
          }
        >
          <ChatView
            characters={characters()}
            selectedChar={selectedChar()!}
            calendar={calendar()!}
            model={modelConfig()?.model || ''}
            messages={messages()}
            activity={activity()}
            routedProfile={selectedRoutedProfile()}
            modelPool={modelPool()}
            onSwitchModel={(profile, model) => {
              if (model !== profile.model) {
                updatePool(profile.provider, [...(modelPool()[profile.provider] ?? []), profile.model, model])
                if (selectedApi() === profile.id) {
                  setEditModel(model)
                  setEditSupportsVision(false)
                  setEditThinking(null)
                }
                setChatThinking(null)
                void apiAction({
                  action: 'save',
                  id: profile.id,
                  provider: profile.provider,
                  model,
                  supports_vision: false,
                  thinking_enabled: null,
                })
              }
            }}
            stickers={stickers()}
            context={context()}
            usage={usage()}
            isCompacting={isCompacting()}
            thinking={chatThinking()}
            thinkingSupported={(selectedRoutedProfile()?.type || 'openai') === 'openai'}
            onThinkingChange={setChatThinking}
            onSticker={sticker => void handleSticker(sticker)}
            onRefreshContext={() => void loadContext(selectedChar()!.char_id)}
            onCompact={() => void handleCompact()}
            inputText={inputText()}
            isSending={isSending()}
            isRefreshing={isRefreshing()}
            activeGreetingCount={activeGreetingCount()}
            onInput={setInputText}
            onSend={content => void handleSend(content)}
            onSelectChar={handleSelectChar}
            onUpdateGreeting={(charId, mode) => void handleUpdateGreeting(charId, mode)}
            onOpenPersona={handleOpenPersona}
            onClearHistory={() => setIsClearModalOpen(true)}
            onRefresh={() => void loadAllData()}
            leaderboardsData={leaderboardsData()}
            activeLeaderboardSourceId={activeLeaderboardSourceId()}
            onLeaderboardSourceChange={setActiveLeaderboardSourceId}
            leaderboardErrors={leaderboardErrors()}
            isRefreshingLeaderboard={isRefreshingLeaderboard()}
            onRefreshLeaderboard={() => void handleRefreshLeaderboards()}
            onApplyLeaderboardModel={handleApplyLeaderboardModel}
          />
        </Show>
      </Show>

      {/* 视图分支 2: 大模型接入与推理引擎工作台 */}
      <Show when={activeTab() === 'config'}>
        <ConfigView
          apiProfiles={apiProfiles()}
          selectedApi={selectedApi()}
          apiName={apiName()}
          apiBusy={apiBusy()}
          apiLoadError={apiLoadError()}
          isRefreshing={isRefreshing()}
          isTestingConn={isTestingConn()}
          connResult={connResult()}
          testChatInput={testChatInput()}
          isTestChatSending={isTestChatSending()}
          testChatReply={testChatReply()}
          characters={characters()}
          activePreset={activePreset()}
          editingConfig={editingConfig()}
          activeApiConfig={activeApiConfig()}
          editProvider={editProvider()}
          editModel={editModel()}
          editBaseUrl={editBaseUrl()}
          editApiKey={editApiKey()}
          showApiKey={showApiKey()}
          editTimeout={editTimeout()}
          editMaxTokens={editMaxTokens()}
          editTemp={editTemp()}
          editMaxHistoryTurns={editMaxHistoryTurns()}
          editSystemPrefix={editSystemPrefix()}
          editType={editType()}
          editContextWindow={editContextWindow()}
          editSupportsVision={editSupportsVision()}
          editThinking={editThinking()}
          testThinking={testThinking()}
          modelPool={poolModels()}
          isSyncingModels={isSyncingModels()}
          onTypeInput={value => {
            setEditType(value)
            setEditSupportsVision(false)
            setEditThinking(null)
          }}
          onContextWindowInput={setEditContextWindow}
          onSupportsVisionInput={setEditSupportsVision}
          onThinkingInput={setEditThinking}
          onTestThinkingInput={setTestThinking}
          onSyncModels={() => void handleSyncModels()}
          onAddModel={model => updatePool(editProvider(), [...poolModels(), model])}
          onRemoveModel={model =>
            updatePool(
              editProvider(),
              poolModels().filter(item => item !== model),
            )
          }
          onResetModels={() => updatePool(editProvider(), activePreset().candidateModels)}
          selectedChar={selectedChar()}
          onSelectApi={chooseApi}
          onApiNameInput={setApiName}
          onAddApi={() => chooseApi()}
          onRemoveApi={() => void apiAction({ action: 'remove', id: selectedApi() })}
          onClearKey={() => void apiAction({ action: 'save', id: selectedApi(), clear_key: true })}
          onActivateApi={id => void apiAction({ action: 'activate', id })}
          onRouteChar={(charId, profileId) =>
            void apiAction({
              action: 'route',
              char_id: charId,
              ...(profileId !== 'default' ? { id: profileId } : {}),
            })
          }
          onApiKeyInput={setEditApiKey}
          onToggleShowApiKey={() => setShowApiKey(!showApiKey())}
          onSelectPreset={handleSelectPreset}
          onBaseUrlInput={value => {
            if (value !== editBaseUrl()) {
              setEditSupportsVision(false)
              setEditThinking(null)
            }
            setEditBaseUrl(value)
          }}
          onModelInput={value => {
            if (value !== editModel()) {
              setEditSupportsVision(false)
              setEditThinking(null)
            }
            setEditModel(value)
          }}
          onTimeoutInput={setEditTimeout}
          onMaxTokensInput={setEditMaxTokens}
          onTempInput={setEditTemp}
          onMaxHistoryTurnsInput={setEditMaxHistoryTurns}
          onSystemPrefixInput={setEditSystemPrefix}
          onSaveModel={() => void handleSaveModelAction()}
          onTestConnection={() => void handleTestConnAction()}
          onTestChatInput={setTestChatInput}
          onTestChatSend={() => void handleTestChatSend()}
        />
      </Show>

      {/* 弹窗: 修正者人设与 Prompt 调优模态框 (独立保留) */}
      <PersonaDialog
        open={isPersonaModalOpen()}
        char={editingChar()}
        editName={editCharName()}
        editSign={editSign()}
        editLocation={editLocation()}
        editGreetingMsg={editGreetingMsg()}
        editSystemPrompt={editSystemPrompt()}
        onNameInput={setEditCharName}
        onSignInput={setEditSign}
        onLocationInput={setEditLocation}
        onGreetingInput={setEditGreetingMsg}
        onSystemPromptInput={setEditSystemPrompt}
        onClose={() => setIsPersonaModalOpen(false)}
        onSave={() => void handleSavePersona()}
      />

      {/* 弹窗: 清空会话记忆二次确认模态框 */}
      <Dialog
        open={isClearModalOpen()}
        onClose={() => setIsClearModalOpen(false)}
        size="sm"
        title="清空会话记忆确认"
        footer={
          <>
            <Button
              size="sm"
              variant="ghost"
              class="rounded-xl text-xs"
              disabled={isClearing()}
              onClick={() => setIsClearModalOpen(false)}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="danger"
              class="rounded-xl text-xs font-medium"
              disabled={isClearing()}
              onClick={() => void handleConfirmClear()}
            >
              {isClearing() ? '正在清空...' : '确认清空'}
            </Button>
          </>
        }
      >
        <div class="space-y-3">
          <p class="text-xs leading-relaxed text-foreground">
            您确定要清空与修正者【
            <strong class="font-semibold text-foreground">{selectedChar()?.char_name}</strong>
            】的历史对话记录吗？
          </p>
          <div class="space-y-1 rounded-2xl border border-warning/30 bg-warning-soft/80 p-3 text-[11px] text-warning-soft-foreground">
            <p class="font-semibold text-warning">注意事项：</p>
            <p class="leading-relaxed text-muted">
              此操作将清除服务端内部的对话记忆并重置大模型上下文滑动窗口。后续向该修正者发信时将开启全新会话，大模型将不再携带此前的历史记忆。
            </p>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
