import type { ManifestProfile, ResourceDistributionData, ResourcePlatform } from '../../../api/resources'
import { Download, FilePlus2, RotateCcw, Trash2 } from '@lucide/solid'
import { For, createSignal, Show } from 'solid-js'
import { deleteManifest, removeManifest, restoreManifest } from '../../../api/resources'
import { useConfirm } from '../../../components/feedback/ConfirmDialog'
import { Section } from '../../../components/layout/Section'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Select } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'
import { platformChannels, platformList, platformNames } from './platformMeta'

export function ManifestLibrary(props: {
  data: ResourceDistributionData
  filter: ResourcePlatform
  onFilterChange: (platform: ResourcePlatform) => void
  onSaved: (data: ResourceDistributionData) => void
  onGenerate: (platform: ResourcePlatform, baseId: string) => void
  onQuickDownload: (platform: ResourcePlatform, id: string) => void
  disabled: boolean
  busy?: boolean
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const confirm = useConfirm()
  const [showRemoved, setShowRemoved] = createSignal(false)
  const [removing, setRemoving] = createSignal<ManifestProfile | null>(null)
  const [removingBusy, setRemovingBusy] = createSignal(false)

  const visible = () =>
    props.data.profiles.filter(p => p.platform === props.filter && Boolean(p.removed) === showRemoved())
  const removedCount = () => props.data.profiles.filter(p => p.platform === props.filter && p.removed).length

  const remove = async () => {
    const target = removing()
    if (!target) return
    setRemovingBusy(true)
    props.onError('')
    props.onNotice('')
    try {
      const result = await removeManifest(target.id)
      props.onSaved(result.data)
      props.onNotice(result.data.operation_notice || '已移入回收区')
      setRemoving(null)
    } catch (e: unknown) {
      props.onError(errorMessage(e, '移除失败'))
    } finally {
      setRemovingBusy(false)
    }
  }

  const restore = async (id: string) => {
    setRemovingBusy(true)
    props.onError('')
    props.onNotice('')
    try {
      const result = await restoreManifest(id)
      props.onSaved(result.data)
      props.onNotice('副本已恢复，尚未应用')
    } catch (e: unknown) {
      props.onError(errorMessage(e, '恢复失败'))
    } finally {
      setRemovingBusy(false)
    }
  }

  const purge = async (target: ManifestProfile) => {
    if (
      !(await confirm({
        title: '彻底删除回收区清单',
        message: `${target.label}\n\n记录将从清单库移除，恢复快照也会送入系统回收站。官方清单和共享资源缓存不受影响。`,
        confirmLabel: '确认彻底删除',
      }))
    ) {
      return
    }
    setRemovingBusy(true)
    props.onError('')
    props.onNotice('')
    try {
      const result = await deleteManifest({ id: target.id })
      if ('catalogue' in result.data) props.onSaved(result.data.catalogue)
      props.onNotice('已彻底删除回收区中的清单')
    } catch (e: unknown) {
      props.onError(errorMessage(e, '删除清单失败'))
    } finally {
      setRemovingBusy(false)
    }
  }

  const busy = () => props.disabled || props.busy || removingBusy()

  return (
    <>
      <Section title="清单库" description="原生清单作为BASE；派生副本可独立生成、应用与移除。语音沿用BASE。">
        <Card class="overflow-hidden p-4 sm:p-5">
          <div class="mb-4 flex flex-wrap items-end gap-3">
            <Field label="平台 / 渠道" class="w-full sm:max-w-xs">
              <Select
                aria-label="清单库渠道"
                value={props.filter}
                onValueChange={key => props.onFilterChange(key as ResourcePlatform)}
                options={platformList.map(p => ({ value: p, label: `${platformNames[p]} · ${platformChannels[p]}` }))}
              />
            </Field>
            <Button variant={showRemoved() ? 'secondary' : 'ghost'} onClick={() => setShowRemoved(v => !v)}>
              <RotateCcw class="size-4" />
              {showRemoved() ? '返回清单库' : `回收区 (${removedCount()})`}
            </Button>
            <Button
              class="sm:ml-auto"
              variant="primary"
              disabled={busy()}
              onClick={() => props.onGenerate(props.filter, '')}
            >
              <FilePlus2 class="size-4" />
              生成副本
            </Button>
          </div>
          <div class="divide-y divide-separator">
            <For each={visible()}>
              {profile => (
                <div class="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div class="min-w-0 flex-1 basis-64 space-y-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-medium">{profile.label}</span>
                      <Badge tone={profile.origin === 'native' ? 'success' : 'accent'}>
                        {profile.origin === 'native' ? '原生BASE' : '派生副本'}
                      </Badge>
                      {props.data.platforms[props.filter].effective_id === profile.id && <Badge>使用中</Badge>}
                      {!profile.ready && !profile.removed && <Badge tone="warning">未就绪</Badge>}
                    </div>
                    <p class="break-all font-mono text-xs text-muted">{profile.assethash}</p>
                    <p class="text-xs text-muted">
                      {profile.origin === 'derived'
                        ? `BASE：${profile.base_label}`
                        : `已核验 · ${profile.version_name}`}{' '}
                      · ID：{profile.id}
                    </p>
                    {profile.error && !profile.removed && <p class="text-xs text-danger">{profile.error}</p>}
                  </div>
                  {profile.removed ? (
                    <div class="flex gap-2">
                      <Button size="sm" variant="secondary" disabled={busy()} onClick={() => void restore(profile.id)}>
                        <RotateCcw class="size-3.5" />
                        恢复
                      </Button>
                      <Button size="sm" variant="danger" disabled={busy()} onClick={() => void purge(profile)}>
                        <Trash2 class="size-3.5" />
                        彻底删除
                      </Button>
                    </div>
                  ) : profile.origin === 'native' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy() || !profile.ready}
                      onClick={() => props.onGenerate(props.filter, profile.id)}
                    >
                      用作BASE
                    </Button>
                  ) : (
                    <Button size="sm" variant="danger" disabled={busy()} onClick={() => setRemoving(profile)}>
                      <Trash2 class="size-3.5" />
                      移除
                    </Button>
                  )}
                  {!profile.removed && profile.ready && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy()}
                      onClick={() => props.onQuickDownload(profile.platform, profile.id)}
                    >
                      <Download class="size-3.5" />
                      配置下载
                    </Button>
                  )}
                </div>
              )}
            </For>
            <Show when={!visible().length}>
              <p class="py-8 text-center text-sm text-muted">{showRemoved() ? '回收区为空' : '该渠道暂无清单'}</p>
            </Show>
          </div>
        </Card>
      </Section>
      <Dialog
        open={Boolean(removing())}
        onClose={() => {
          if (!removingBusy()) setRemoving(null)
        }}
        title="移除派生副本"
        footer={
          <>
            <Button variant="secondary" disabled={removingBusy()} onClick={() => setRemoving(null)}>
              取消
            </Button>
            <Button variant="danger" disabled={removingBusy()} onClick={() => void remove()}>
              移入回收区
            </Button>
          </>
        }
      >
        <div class="space-y-3">
          <p>{removing()?.label}</p>
          <p class="text-sm text-muted">
            正在使用时会先切换到本渠道保险方案。原生BASE、共享语音和实际资产保留，副本可从回收区恢复。
          </p>
        </div>
      </Dialog>
    </>
  )
}
