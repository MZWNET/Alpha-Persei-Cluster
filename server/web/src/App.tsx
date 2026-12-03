import type { Accessor } from 'solid-js'
import { ShieldCheck } from '@lucide/solid'
import { Match, Show, Switch, createMemo, createSignal, onSettled } from 'solid-js'
import { getStoredApiBase, setStoredApiBase } from './api/client'
import { ConfirmProvider } from './components/feedback/ConfirmDialog'
import { ErrorBoundary } from './components/feedback/ErrorBoundary'
import { ToastProvider } from './components/feedback/Toast'
import { navItems, tabIdFromHash } from './components/shell/navigation'
import { Sidebar } from './components/shell/Sidebar'
import { SkinBackdrop } from './components/shell/SkinBackdrop'
import { TopBar } from './components/shell/TopBar'
import { Button } from './components/ui/Button'
import { Card } from './components/ui/Card'
import { Field, Input } from './components/ui/Field'
import AgreementPanel from './features/agreement/AgreementPanel'
import AdminLockScreen from './features/auth/AdminLockScreen'
import { ServerProvider, useServer } from './state/server'
import { SkinProvider } from './state/skin'
import { ThemeProvider } from './state/theme'

const isStandaloneAgreement =
  typeof window !== 'undefined' && window.location.pathname.toLowerCase().includes('agreement.html')

function Workspace(props: { tab: Accessor<string>; selectTab: (key: string) => void }) {
  const server = useServer()
  const [connectionBase, setConnectionBase] = createSignal(getStoredApiBase())

  const activeFeature = createMemo(() => {
    const item = navItems.find(entry => entry.id === props.tab())
    if (!item) return null
    if (item.id === 'saves') return item
    return server.saves().some(save => save.filename === server.selectedSave()) ? item : null
  })

  return (
    <div class="min-w-0 flex-1 ps-4 sm:ps-6 lg:ps-8">
      <Show when={server.saveCatalogLoading() && !server.saveCatalogLoaded()}>
        <p role="status" class="text-sm text-muted">
          正在读取存档列表…
        </p>
      </Show>

      <Show when={server.saveCatalogError()}>
        <Card class="mb-5 space-y-4 p-5">
          <div role="alert">
            <h2 class="font-semibold">无法读取存档列表</h2>
            <p class="mt-1 text-sm text-muted">{server.saveCatalogError()}</p>
          </div>
          <div class="flex flex-wrap items-end gap-3">
            <Field label="服务地址" class="min-w-56 flex-1">
              <Input
                value={connectionBase()}
                onInput={event => setConnectionBase(event.currentTarget.value)}
                placeholder="留空使用当前网页所在服务"
              />
            </Field>
            <Button
              disabled={server.saveCatalogLoading()}
              onClick={() => {
                if (connectionBase() !== getStoredApiBase()) setStoredApiBase(connectionBase())
                else void server.refreshSaves().catch(() => undefined)
              }}
            >
              {server.saveCatalogLoading() ? '读取中…' : '重新连接'}
            </Button>
          </div>
        </Card>
      </Show>

      <Show
        when={
          server.saveCatalogLoaded() && !server.saves().length && !server.saveCatalogError() && props.tab() !== 'saves'
        }
      >
        <Card class="space-y-3 p-5">
          <h2 class="font-semibold">尚无可管理的存档</h2>
          <p class="text-sm text-muted">可以在存档管理页配置并生成第一个存档。</p>
          <Button onClick={() => props.selectTab('saves')}>生成新存档</Button>
        </Card>
      </Show>

      <Show when={activeFeature()} keyed>
        {item => (
          <Show when={`${server.selectedSave()}#${item.id}`} keyed>
            <ErrorBoundary fallbackTitle={`${item.label}面板组件异常`}>
              <item.Panel />
            </ErrorBoundary>
          </Show>
        )}
      </Show>
    </div>
  )
}

function Console() {
  const server = useServer()
  const [tab, setTab] = createSignal(tabIdFromHash() || 'overview')

  const selectTab = (key: string) => {
    setTab(key)
    window.history.replaceState(null, '', `#${key}`)
  }

  onSettled(() => {
    const onHashChange = () => {
      const id = tabIdFromHash()
      if (id) setTab(id)
    }
    const onNavEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail
      if (detail && navItems.some(item => item.id === detail)) selectTab(detail)
    }
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('nav-to-tab', onNavEvent)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('nav-to-tab', onNavEvent)
    }
  })

  return (
    <Switch>
      <Match when={server.authLoading()}>
        <div class="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-foreground">
          <div class="flex animate-pulse items-center gap-3 rounded-2xl border border-separator bg-surface p-4 text-sm text-muted shadow-sm">
            <ShieldCheck class="size-5 animate-spin text-accent" />
            <span>正在检查控制台安全会话…</span>
          </div>
        </div>
      </Match>
      <Match when={server.authEnabled() && !server.isAuthenticated()}>
        <SkinBackdrop />
        <AdminLockScreen />
      </Match>
      <Match when={true}>
        <div class="min-h-screen text-foreground">
          <SkinBackdrop />
          <div class="relative">
            <TopBar onSelectTab={selectTab} />
            <div class="mx-auto w-full max-w-[1600px] px-4 pt-6 pb-16 sm:px-6">
              <div class="flex items-start">
                <Sidebar active={tab()} onSelectTab={selectTab} />
                <Workspace tab={tab} selectTab={selectTab} />
              </div>
            </div>
          </div>
        </div>
      </Match>
    </Switch>
  )
}

export default function App() {
  if (isStandaloneAgreement) document.title = '关于 · 深空之眼'
  return (
    <ThemeProvider>
      <SkinProvider>
        <ToastProvider>
          <ConfirmProvider>
            <Show
              when={isStandaloneAgreement}
              fallback={
                <ServerProvider>
                  <Console />
                </ServerProvider>
              }
            >
              <div class="flex min-h-screen flex-col items-center bg-background px-4 py-8 text-foreground sm:px-6">
                <div class="w-full max-w-[960px]">
                  <ErrorBoundary fallbackTitle="关于面板异常">
                    <AgreementPanel standalone />
                  </ErrorBoundary>
                </div>
              </div>
            </Show>
          </ConfirmProvider>
        </ToastProvider>
      </SkinProvider>
    </ThemeProvider>
  )
}
