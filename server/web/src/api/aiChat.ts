import type { ApiResponse } from './client'
import { apiRequest, getActiveUid } from './client'

export interface CharacterItem {
  char_id: number
  id: number
  char_name: string
  name: string
  hero_id: number
  avatar: string
  avatar_icon?: number
  icon_frame?: number
  level: number
  sign: string
  ip_location: string
  location: string
  greeting_msg: string
  system_prompt: string
  is_active: boolean
  message_count: number
  last_message: string
  last_time: number
  birthday: string
  greeting_mode: 'all' | 'holiday' | 'birthday' | 'none'
}

export interface CalendarData {
  today: {
    solar_date: string
    lunar_date: string
    solar_term: string | null
    holidays: string[]
    hero_birthdays: Array<{ hero_id: number; hero_name: string }>
    is_player_birthday: boolean
    holiday_greeting_heroes: number[]
    date?: string
    lunar_str?: string
  }
  current_month: number
  month_heroes: Array<{
    record_id: number
    hero_name: string
    birthday: string
    day: number
    organization: string
    is_today: boolean
  }>
  total_month_birthdays: number
}

export interface AIChatConfigData {
  provider: string
  model: string
  base_url: string
  api_key_masked: string
  has_api_key: boolean
  fallback_model: string
  timeout_seconds: number
  max_tokens: number
  temperature: number
  max_history_turns?: number
  context_window_tokens?: number
  supports_vision?: boolean
  thinking_enabled?: boolean | null
  system_prefix?: string
}

export interface ChatStickerItem {
  id: number
  name: string
  icon_url: string
  hero_name?: string
  emotion_tag?: string
}

export interface AIChatContextData {
  used_tokens: number
  context_window_tokens: number
  reserved_output_tokens: number
  has_summary?: boolean
  recent_events?: Array<{ type: string; name: string }>
}

export interface AIChatUsage {
  input_tokens?: number | null
  output_tokens?: number | null
  reasoning_tokens?: number | null
}

export interface AIChatActivity {
  characters: Array<{ char_id: number; last_time: number; proactive_unread: number; latest_proactive_msg_id: number }>
  proactive_unread: number
}

export interface ChatHistoryMessage {
  id: number
  char_id: number
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  model?: string
  latency_ms?: number
  is_fallback?: boolean
  message_type?: number
  sticker_id?: number
  sticker_name?: string
  sticker_icon_url?: string
  input_mode?: 'text' | 'vision'
  vision_fallback?: boolean
  thinking_enabled?: boolean | null
  proactive_reason?: string | null
  proactive_message_id?: number | null
  mail_records?: Array<{
    mail_id: number
    title: string
    content: string
    attachments: Array<{ id: number; name?: string; number: number }>
  }>
  tool_trace?: Array<{ name: string; ok: boolean }>
}

export interface AIChatReplyData {
  reply?: string
  content?: string
  model?: string
  latency_ms?: number
  is_fallback?: boolean
  message_type?: number
  sticker_id?: number
  sticker_name?: string
  sticker_icon_url?: string
  input_mode?: 'text' | 'vision'
  vision_fallback?: boolean
  thinking_enabled?: boolean | null
  usage?: AIChatUsage
  mail_records?: ChatHistoryMessage['mail_records']
  tool_trace?: ChatHistoryMessage['tool_trace']
}

export interface AIChatConnectionTestResult {
  success: boolean
  latency_ms: number
  reply?: string
  error?: string
  model?: string
  provider?: string
}

export interface ApiProfile extends AIChatConfigData {
  id: string
  name: string
  type: string
}
export interface ApiProfiles {
  storage: string
  active_id: string
  profiles: ApiProfile[]
  routes: Record<string, string>
}

// ===========================================================================
// AI 修正者聊天 (/api/gm/aichat)
// ===========================================================================

export async function fetchApiProfiles() {
  return apiRequest<ApiProfiles>('/api/gm/aichat/apis')
}
export async function fetchApiModels(profileId: string) {
  return apiRequest<{ profile_id: string; provider: string; models: string[] }>(
    `/api/gm/aichat/models?profile_id=${encodeURIComponent(profileId)}`,
  )
}
export async function updateApiProfiles(payload: Record<string, unknown>) {
  return apiRequest<ApiProfiles>('/api/gm/aichat/apis', { method: 'POST', body: JSON.stringify(payload) })
}

export async function fetchAIChatCharacters(
  uid: number = getActiveUid(),
): Promise<ApiResponse<{ characters: CharacterItem[] }>> {
  return apiRequest(`/api/gm/aichat/characters?uid=${uid}`)
}

export async function fetchAIChatCalendar(uid: number = getActiveUid()): Promise<ApiResponse<CalendarData>> {
  return apiRequest(`/api/gm/aichat/calendar?uid=${uid}`)
}

export async function fetchAIChatConfig(): Promise<ApiResponse<AIChatConfigData>> {
  return apiRequest('/api/gm/aichat/config')
}

export async function testAIChatConnection(
  provider?: string,
  profileId?: string,
): Promise<ApiResponse<AIChatConnectionTestResult>> {
  return apiRequest('/api/gm/aichat/test_connection', {
    method: 'POST',
    body: JSON.stringify({ provider, profile_id: profileId }),
  })
}

export async function fetchAIChatHistory(
  charId?: number,
  limit: number = 50,
  uid: number = getActiveUid(),
): Promise<ApiResponse<{ messages: ChatHistoryMessage[]; total: number; source?: string }>> {
  const query = charId ? `uid=${uid}&char_id=${charId}&limit=${limit}` : `uid=${uid}&limit=${limit}`
  return apiRequest(`/api/gm/aichat/history?${query}`)
}

export async function sendAIChatMessage(
  charId: number,
  content: string,
  uid: number = getActiveUid(),
  thinkingEnabled?: boolean | null,
): Promise<ApiResponse<AIChatReplyData>> {
  return apiRequest('/api/gm/aichat/chat', {
    method: 'POST',
    body: JSON.stringify({
      uid,
      char_id: charId,
      content,
      thinking_enabled: thinkingEnabled ?? undefined,
    }),
  })
}

export async function fetchAIChatStickers(uid: number = getActiveUid()) {
  return apiRequest<{ stickers: ChatStickerItem[] }>(`/api/gm/aichat/stickers?uid=${uid}`)
}
export async function fetchAIChatActivity(uid: number = getActiveUid()) {
  return apiRequest<AIChatActivity>(`/api/gm/aichat/activity?uid=${uid}`)
}
export async function markAIChatActivityRead(charId: number, throughMsgId: number, uid: number) {
  return apiRequest<AIChatActivity>('/api/gm/aichat/activity/read', {
    method: 'POST',
    body: JSON.stringify({ uid, char_id: charId, through_msg_id: throughMsgId }),
  })
}
export async function fetchAIChatContext(charId: number, uid: number = getActiveUid()) {
  return apiRequest<AIChatContextData>(`/api/gm/aichat/context?uid=${uid}&char_id=${charId}`)
}
export async function compactAIChatContext(charId: number, uid: number = getActiveUid()) {
  return apiRequest<AIChatContextData>('/api/gm/aichat/compact', {
    method: 'POST',
    body: JSON.stringify({ uid, char_id: charId }),
  })
}
export async function sendAIChatSticker(
  charId: number,
  stickerId: number,
  uid: number,
  thinkingEnabled: boolean | null,
) {
  return apiRequest<AIChatReplyData>('/api/gm/aichat/chat', {
    method: 'POST',
    body: JSON.stringify({
      uid,
      char_id: charId,
      message_type: 2,
      sticker_id: stickerId,
      thinking_enabled: thinkingEnabled ?? undefined,
    }),
  })
}
export async function testAIChatPlainReply(profileId: string, content: string, thinkingEnabled: boolean | null) {
  return apiRequest<{ model: string; reply: string; latency_ms: number; thinking_enabled?: boolean | null }>(
    '/api/gm/aichat/test_chat',
    {
      method: 'POST',
      body: JSON.stringify({
        profile_id: profileId,
        content,
        thinking_enabled: thinkingEnabled ?? undefined,
      }),
    },
  )
}

export async function clearAIChatHistory(charId?: number, uid: number = getActiveUid()): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/aichat/clear_history', {
    method: 'POST',
    body: JSON.stringify({ uid, char_id: charId }),
  })
}

export async function updateAIChatPersona(payload: {
  char_id: number
  char_name?: string
  sign?: string
  ip_location?: string
  greeting_msg?: string
  system_prompt?: string
}): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/aichat/update_persona', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateAIChatGreetingSettings(
  charId: number,
  mode: 'all' | 'holiday' | 'birthday' | 'none',
  uid: number = getActiveUid(),
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/aichat/greeting_settings', {
    method: 'POST',
    body: JSON.stringify({ uid, char_id: charId, mode }),
  })
}

export async function triggerAIChatGreeting(
  uid: number = getActiveUid(),
  force: boolean = false,
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/aichat/trigger_greeting', {
    method: 'POST',
    body: JSON.stringify({ uid, force }),
  })
}

// ===========================================================================
// 大模型 Chat 与拟真写作能力排行榜 (/api/gm/aichat/leaderboards)
// ===========================================================================

export interface LeaderboardItem {
  rank: number
  model: string
  provider: string
  score: number | null
  sub_score: string
  metric_val: string
  details?: Record<string, string | number | undefined>
  tags?: string[]
}

export interface LeaderboardSource {
  id: string
  name: string
  icon: string
  url: string
  metric_name: string
  description: string
  columns: string[]
  items: LeaderboardItem[]
  updated_at?: string
  status?: string
  error?: string
}

export interface LeaderboardsData {
  updated_at: string
  sources: LeaderboardSource[]
}

export async function fetchAIChatLeaderboards(): Promise<ApiResponse<LeaderboardsData>> {
  return apiRequest<LeaderboardsData>('/api/gm/aichat/leaderboards')
}

export async function refreshAIChatLeaderboards(): Promise<
  ApiResponse<{ success: boolean; updated_sources: number; errors: string[]; data: LeaderboardsData }>
> {
  return apiRequest('/api/gm/aichat/leaderboards/refresh', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
