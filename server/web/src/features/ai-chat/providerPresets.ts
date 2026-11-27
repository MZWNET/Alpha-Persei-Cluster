// 主流服务商厂商预设矩阵
export interface ProviderPreset {
  id: string
  name: string
  badge: string
  type: string
  defaultBaseUrl: string
  defaultModel: string
  candidateModels: string[]
  credentialHint: string
  hint: string
}

export const providerPresets: ProviderPreset[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: '官方原生/极速',
    type: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    defaultModel: 'gemini-3.8-flash',
    candidateModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.1-pro'],
    credentialHint: '当前存档独立配置',
    hint: 'Google 原生端点，支持高并发免费额度与极速首字输出。',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: '深度求索/高性价比',
    type: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    candidateModels: ['deepseek-flash', 'deepseek-v4-pro'],
    credentialHint: '当前存档独立配置',
    hint: '国内直连，高性价比与强逻辑，文学角色拟真表现极佳。',
  },
  {
    id: 'ollama',
    name: '本地 Ollama / LMStudio',
    badge: '局域网离线/免Key',
    type: 'openai',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.3:70b',
    candidateModels: ['deepseek-r1:32b', 'qwen2.5:72b', 'llama3.3:70b', 'qwen2.5:14b', 'llama3.1:8b'],
    credentialHint: '免配置 (本地免鉴权)',
    hint: '本地硬件离线推理，零外网依赖、免梯子、免 API Key，私密安全。',
  },
  {
    id: 'openai',
    name: 'OpenAI 官方',
    badge: '标准端点/前沿矩阵',
    type: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5.6',
    candidateModels: [
      'gpt-6-astra',
      'gpt-5.6',
      'gpt-5.6-sol',
      'gpt-5.6-terra',
      'gpt-5.6-luna',
      'gpt-5.5',
      'gpt-5.5-pro',
      'gpt-5.4',
      'gpt-5.4-pro',
      'gpt-5.4-mini',
      'gpt-5.4-nano',
      'gpt-5.3-codex',
      'gpt-5.2',
      'gpt-5.2-pro',
      'gpt-5.1',
      'gpt-5',
      'gpt-5-pro',
      'gpt-5-mini',
      'gpt-5-nano',
      'o3',
      'o3-pro',
      'gpt-4.1',
      'gpt-4.1-mini',
      'gpt-4o',
      'gpt-4o-mini',
    ],
    credentialHint: '当前存档独立配置',
    hint: 'OpenAI 官方国际 API 端点，强大前沿矩阵（GPT-6 / GPT-5.x / o3 / 4.x）。',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    badge: '高级拟真/情感叙事',
    type: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-5',
    candidateModels: [
      'claude-fable-5',
      'claude-opus-5',
      'claude-opus-4-8',
      'claude-opus-4-7',
      'claude-opus-4-6',
      'claude-opus-4-5-20251101',
      'claude-sonnet-5',
      'claude-sonnet-4-6',
      'claude-sonnet-4-5-20250929',
      'claude-haiku-4-5-20251001',
    ],
    credentialHint: '当前存档独立配置',
    hint: 'Claude 官方 API 端点，细腻自然的角色情感拟真与文风塑造能力。',
  },
  {
    id: 'custom',
    name: '自定义 OpenAI 兼容 / OneAPI',
    badge: '聚合代理',
    type: 'openai',
    defaultBaseUrl: '',
    defaultModel: '',
    candidateModels: [],
    credentialHint: '当前存档独立配置',
    hint: '兼容所有第三方反代、聚合中转站（NewAPI / OneAPI）或自建网关。',
  },
]
