import { ExternalLink, Moon, ShieldCheck, Sun } from '@lucide/solid'
import { Show, createSignal, onSettled } from 'solid-js'
import { PageHeader } from '../../components/layout/PageHeader'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Tabs } from '../../components/ui/Tabs'
import { useTheme } from '../../state/theme'
import { PermissionContent, PrivacyContent, SupportContent, TermsContent } from './AgreementContent'
import IDEContributorsGrid from './contributors/IDEContributorsGrid'
import ModelContributorsChart from './contributors/ModelContributorsChart'

type SubTabKey = 'support' | 'permission' | 'privacy' | 'terms' | 'dev'

const subTabKeys: SubTabKey[] = ['support', 'permission', 'privacy', 'terms', 'dev']

const tabItems = [
  { id: 'support', label: '关于可能的故障' },
  { id: 'permission', label: '关于权限与原理' },
  { id: 'privacy', label: '关于数据与隐私' },
  { id: 'terms', label: '个人声明' },
  { id: 'dev', label: '开发信息' },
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

  const consoleUrl = `${window.location.origin}/web/`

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
            <Button size="sm" onClick={() => window.open(consoleUrl, '_blank')}>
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
        <Show when={activeTab() === 'dev'}>
          <Section
            title="参与本项目构建的模型"
            description="统计了本项目中所有参与设计、问题解决、思路讨论、数据搜集、素材整理的模型贡献者，并按照贡献大小进行排名。没有他们，项目可能根本不会存在。"
          >
            <ModelContributorsChart />
          </Section>
          <Section
            title="参与本项目构建的 IDE 与工程环境"
            description="记录了在项目逆向工程、协议分析、底层调试、引擎解构、原生应用构建及智能体结对编码中发挥核心作用的关键工具与工作台，排名不分先后。"
          >
            <IDEContributorsGrid />
          </Section>
        </Show>
      </div>
    </div>
  )
}
