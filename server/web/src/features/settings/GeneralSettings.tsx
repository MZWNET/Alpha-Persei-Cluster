import type { ParentProps } from 'solid-js'
import { Database, Save, Undo2 } from '@lucide/solid'
import { createEffect, createSignal, Show } from 'solid-js'
import { getStoredApiBase, setStoredApiBase } from '../../api/client'
import { useConfirm } from '../../components/feedback/ConfirmDialog'
import { useToast } from '../../components/feedback/Toast'
import { FieldGrid } from '../../components/layout/FieldGrid'
import { PageHeader } from '../../components/layout/PageHeader'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card, CardContent } from '../../components/ui/Card'
import { Field, Input, Select } from '../../components/ui/Field'
import { useServer } from '../../state/server'
import { useTheme } from '../../state/theme'
import { SecuritySettings } from './SecuritySettings'

const densityOptions = [
  { value: 'comfortable', label: '标准' },
  { value: 'compact', label: '紧凑' },
] as const

export function GeneralSettings(props: ParentProps) {
  const server = useServer()
  const toast = useToast()
  const confirm = useConfirm()
  const theme = useTheme()
  const [name, setName] = createSignal('')
  const [operator, setOperator] = createSignal('')
  const [apiBase, setApiBase] = createSignal(getStoredApiBase())
  const [density, setDensity] = createSignal(localStorage.getItem('cp_density') || 'comfortable')

  createEffect(
    () => server.consoleName(),
    value => {
      setName(value)
    },
  )
  createEffect(
    () => server.operatorName(),
    value => {
      setOperator(value)
    },
  )

  const saveSettings = () => {
    const address = apiBase().trim().replace(/\/+$/, '')
    if (address) {
      try {
        const url = new URL(address)
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid protocol')
      } catch {
        toast('danger', '请填写完整的http/https服务地址，或留空使用当前主机')
        return
      }
    }
    server.setConsoleName(name().trim() || 'V5 控制面板')
    server.setOperatorName(operator().trim() || 'admin')
    localStorage.setItem('cp_density', density())
    toast('success', '偏好设置已成功保存并实时更新顶栏与侧边栏')
    if (address !== getStoredApiBase()) setStoredApiBase(address)
  }

  const resetSettings = async () => {
    if (!(await confirm({ title: '恢复默认设置', message: '确定恢复控制台偏好设置和主题吗？' }))) return
    setName('V5 控制面板')
    setOperator('admin')
    setApiBase(getStoredApiBase())
    setDensity('comfortable')
    server.setConsoleName('V5 控制面板')
    server.setOperatorName('admin')
    localStorage.setItem('cp_density', 'comfortable')
    theme.setMode('system')
    toast('info', '偏好设置与界面主题已恢复为初始默认值（跟随系统）')
  }

  return (
    <>
      <PageHeader
        title="系统设置"
        description="控制台显示偏好、当前存档工作区与服务端运维工具。"
        actions={
          <>
            <Button size="sm" variant="secondary" class="gap-1.5" onClick={() => void resetSettings()}>
              <Undo2 class="size-3.5" />
              恢复默认
            </Button>
            <Button size="sm" class="gap-1.5" onClick={saveSettings}>
              <Save class="size-3.5" />
              保存设置
            </Button>
          </>
        }
      />

      <div class="grid gap-4 lg:grid-cols-5">
        <Section title="基础设置与存档工作区" description="控制台标识、操作员与当前管理存档" class="lg:col-span-2">
          <Card class="h-full">
            <CardContent class="space-y-4 p-5">
              <FieldGrid cols={1}>
                <Field label="控制台名称">
                  <Input
                    value={name()}
                    onInput={event => setName(event.currentTarget.value)}
                    placeholder="控制台名称（同步显示于顶栏左上角）"
                  />
                </Field>

                <Field label="操作人标识">
                  <Input
                    class="font-mono"
                    value={operator()}
                    onInput={event => setOperator(event.currentTarget.value)}
                    placeholder="admin（同步显示于顶栏右上角）"
                  />
                </Field>

                <Field
                  label="当前管理存档"
                  description={
                    server.managedSave()
                      ? `${server.managedSave()!.nick} · Lv.${server.managedSave()!.level} · UID ${server.managedSave()!.uid}`
                      : '请在顶栏选择存档'
                  }
                >
                  <Input value={server.managedSave()?.name || '尚未选择存档'} readonly />
                </Field>

                <Field label="列表密度">
                  <Select options={densityOptions} value={density()} onValueChange={setDensity} />
                </Field>
              </FieldGrid>

              <div class="space-y-3 rounded-xl border border-separator/80 bg-surface-secondary/25 p-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 text-xs font-semibold">
                    <Database class="size-3.5 text-accent" />
                    <span>存档管理</span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    class="h-6 gap-1 px-2 text-[11px]"
                    onClick={() => window.dispatchEvent(new CustomEvent('nav-to-tab', { detail: 'saves' }))}
                  >
                    打开存档管理
                  </Button>
                </div>
                <div class="text-[11px] leading-relaxed text-muted">
                  顶栏选择需要管理的存档；新建存档和生成参数请进入存档管理页。游戏内也通过选区列表选择对应存档。
                </div>
              </div>

              <Field
                label="控制面板服务端地址"
                description="用于面板连接游戏服务端，保存设置后应用；留空跟随当前页面地址。AI模型接口与密钥请到“AI修正者”配置。"
              >
                <Input
                  class="font-mono"
                  value={apiBase()}
                  onInput={event => setApiBase(event.currentTarget.value)}
                  placeholder="留空默认同源相对路径 (自动跟随当前访问主机)"
                />
              </Field>

              <Show when={server.authEnabled()}>
                <SecuritySettings />
              </Show>
            </CardContent>
          </Card>
        </Section>

        {props.children}
      </div>
    </>
  )
}
