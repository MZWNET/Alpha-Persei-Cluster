import { ExternalLink, Moon, ShieldCheck, Sun } from '@lucide/solid'
import { Show, createSignal, onSettled } from 'solid-js'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Tabs } from '../../components/ui/Tabs'
import { useTheme } from '../../state/theme'
import { PermissionContent, PrivacyContent, SupportContent, TermsContent } from './AgreementContent'

type SubTabKey = 'support' | 'permission' | 'privacy' | 'terms'

const subTabKeys: SubTabKey[] = ['support', 'permission', 'privacy', 'terms']

const tabItems = [
  { id: 'support', label: '关于可能的故障' },
  { id: 'permission', label: '关于权限与原理' },
  { id: 'privacy', label: '关于数据与隐私' },
  { id: 'terms', label: '个人声明' },
] as const

function initialTab(): SubTabKey {
  const params = new URLSearchParams(window.location.search)
  const tabParam = params.get('tab') as SubTabKey | null
  if (tabParam && subTabKeys.includes(tabParam)) return tabParam
  const hash = window.location.hash.replace('#', '')
  if (subTabKeys.includes(hash as SubTabKey)) return hash as SubTabKey
  return 'support'
}

export default function AgreementPanel(props: { standalone?: boolean }) {
  const { resolved, setMode } = useTheme()

  const [activeTab, setActiveTab] = createSignal<SubTabKey>(initialTab())

  onSettled(() => {
    const handleUrlChange = () => {
      const tabParam = new URLSearchParams(window.location.search).get('tab') as SubTabKey | null
      if (tabParam && subTabKeys.includes(tabParam)) setActiveTab(tabParam)
    }
    window.addEventListener('popstate', handleUrlChange)
    return () => window.removeEventListener('popstate', handleUrlChange)
  })

  const handleTabChange = (key: string) => {
    setActiveTab(key as SubTabKey)
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', key)
      window.history.replaceState(null, '', url.toString())
    } catch {
      // 静默兼容
    }
  }

  const openGMConsole = () => {
    const url = window.location.protocol.startsWith('http')
      ? `${window.location.protocol}//${window.location.host}/web/gm_console.html`
      : 'http://127.0.0.1/web/gm_console.html'
    window.open(url, '_blank')
  }

  const consoleUrl = window.location.protocol.startsWith('http')
    ? `${window.location.protocol}//${window.location.host}/web/gm_console.html`
    : 'http://127.0.0.1/web/gm_console.html'

  return (
    <div class="space-y-6">
      <PageHeader
        title="关于"
        description="本项目的少量功能描述版"
        actions={
          <Show
            when={props.standalone}
            fallback={
              <Badge tone="accent">
                <ShieldCheck class="size-3.5" />
                本地自包含已生效
              </Badge>
            }
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMode(resolved() === 'dark' ? 'light' : 'dark')}
              aria-label="切换色彩主题"
            >
              <Show when={resolved() === 'dark'} fallback={<Moon class="size-4" />}>
                <Sun class="size-4" />
              </Show>
              <span class="hidden sm:inline">{resolved() === 'dark' ? '浅色模式' : '深色模式'}</span>
            </Button>
            <Button size="sm" onClick={openGMConsole}>
              <ExternalLink class="size-4" />
              <span>打开 GM 控制台</span>
            </Button>
          </Show>
        }
      />

      <Tabs class="w-full" items={tabItems} active={activeTab()} onChange={handleTabChange} />

      <div class="mt-4 space-y-4">
        <Show when={activeTab() === 'support'}>
          <SupportContent consoleUrl={consoleUrl} />
        </Show>
        <Show when={activeTab() === 'permission'}>
          <PermissionContent />
        </Show>
        <Show when={activeTab() === 'privacy'}>
          <PrivacyContent />
        </Show>
        <Show when={activeTab() === 'terms'}>
          <TermsContent />
        </Show>
      </div>
    </div>
  )
}
