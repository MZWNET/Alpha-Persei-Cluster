import type { CheckUpdateData, EnqueuedDownload, ResourcePlatform } from '../../../api/resources'
import { CloudDownload, Plus, RefreshCw } from '@lucide/solid'
import { For, createSignal, Show } from 'solid-js'
import { checkOfficialUpdate, enqueueOfficialManifest } from '../../../api/resources'
import { Section } from '../../../components/layout/Section'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Select } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'
import { platformChannels, platformList, platformNames } from '../manifests/platformMeta'

export function OfficialResourceProbe(props: { online: boolean; onQueued: (result: EnqueuedDownload) => void }) {
  const [platform, setPlatform] = createSignal<ResourcePlatform>('pc')
  const [open, setOpen] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [adding, setAdding] = createSignal(false)
  const [result, setResult] = createSignal<CheckUpdateData | null>(null)
  const [error, setError] = createSignal('')

  const check = async () => {
    setOpen(true)
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const response = await checkOfficialUpdate(platform())
      if (response.code !== 0) throw new Error(response.msg)
      setResult(response.data)
    } catch (e: unknown) {
      setError(errorMessage(e, '检测失败'))
    } finally {
      setBusy(false)
    }
  }

  const addManifest = async () => {
    const current = result()
    if (!current?.remote_assethash || current.platform !== platform() || busy() || adding()) return
    setAdding(true)
    setError('')
    try {
      const response = await enqueueOfficialManifest(platform(), current.remote_assethash)
      if (response.code !== 0) throw new Error(response.msg)
      setOpen(false)
      props.onQueued(response.data)
    } catch (e: unknown) {
      setError(errorMessage(e, '添加主清单任务失败'))
    } finally {
      setAdding(false)
    }
  }

  return (
    <>
      <Section title="官方资源更新" description="查看所选渠道的官方版本与差异，并将主清单加入下载队列。">
        <Card class="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_20rem] md:items-center">
          <div class="flex items-start gap-3">
            <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
              <CloudDownload class="size-5" />
            </span>
            <div>
              <h3 class="font-semibold">检查官方资源</h3>
              <p class="mt-2 text-sm text-muted">探测只读取元数据与本地缓存，不自动下载缺失清单。</p>
              <div class="mt-3 flex gap-2">
                <Badge>{platformNames[platform()]}</Badge>
                <Badge>{result() ? `${result()!.remote_app_version} / ${result()!.remote_version}` : '尚未检测'}</Badge>
              </div>
            </div>
          </div>
          <div class="space-y-3">
            <Field label={`检测平台 · channelId=${platformChannels[platform()]}`}>
              <Select
                aria-label="更新检测平台"
                value={platform()}
                disabled={busy() || adding()}
                onValueChange={key => {
                  setPlatform(key as ResourcePlatform)
                  setResult(null)
                }}
                options={platformList.map(p => ({ value: p, label: platformNames[p] }))}
              />
            </Field>
            <Button
              class="w-full"
              variant="secondary"
              disabled={!props.online || busy() || adding()}
              onClick={() => void check()}
            >
              <CloudDownload class="size-4" />
              检查更新
            </Button>
          </div>
        </Card>
      </Section>
      <Dialog
        open={open()}
        onClose={() => setOpen(false)}
        title="官方更新检测"
        description={`${platformNames[platform()]} · channelId=${platformChannels[platform()]}`}
        size="lg"
        footer={
          <div class="flex w-full flex-wrap justify-between gap-2">
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              关闭
            </Button>
            <div class="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={!props.online || busy() || adding()}
                onClick={() => void check()}
              >
                重新检测
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!props.online || busy() || adding() || !result()?.remote_assethash}
                onClick={() => void addManifest()}
                loading={adding()}
              >
                <Plus class="size-4" />
                {adding() ? '正在加入…' : '将主清单加入队列'}
              </Button>
            </div>
          </div>
        }
      >
        <div class="space-y-4">
          {busy() && (
            <p class="flex items-center gap-2 py-8 text-muted">
              <RefreshCw class="size-4 animate-spin" />
              正在探测官方最新版本…
            </p>
          )}
          {error() && (
            <p role="alert" class="text-sm text-danger">
              {error()}
            </p>
          )}
          <Show when={result()}>
            {result => (
              <>
                <div class="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-3">
                  <For
                    each={[
                      [
                        '本地清单绑定版本',
                        `${result().local_app_version || '未知'} / ${result().local_version}`,
                        result().local_version_name,
                      ],
                      [
                        '官方清单绑定版本',
                        `${result().remote_app_version || '未知'} / ${result().remote_version}`,
                        result().remote_version_name,
                      ],
                      ['官方最新安装包', result().remote_install_version || '未返回', 'install 条目'],
                    ]}
                  >
                    {([title, value, description]) => (
                      <div>
                        <p class="text-xs text-muted">{title}</p>
                        <p class="my-1 font-mono text-lg font-semibold">{value}</p>
                        <p class="text-xs text-muted">{description}</p>
                      </div>
                    )}
                  </For>
                </div>
                <div class="space-y-3 rounded-xl bg-surface-secondary p-3 text-xs select-text">
                  <p>
                    请求渠道：{result().platform} · channelId={result().channel_id}
                  </p>
                  <div>
                    <p class="text-muted">本地完整清单名</p>
                    <p class="break-all font-mono">{result().local_assethash}</p>
                  </div>
                  <div>
                    <p class="text-muted">官方完整清单名（noInstall）</p>
                    <p class="break-all font-mono">{result().remote_assethash}</p>
                  </div>
                  <p class="text-muted">
                    {result().remote_manifest_present
                      ? result().remote_manifest_valid
                        ? '本渠道清单已保存，可在主动下载管理中选择。'
                        : '已有同名文件，但校验失败。'
                      : '本渠道尚未保存此清单。'}
                  </p>
                </div>
                {Boolean(result().remote_candidates?.length) && (
                  <div class="space-y-2">
                    <h3 class="text-sm font-medium">官方接口返回条目</h3>
                    <For each={result().remote_candidates}>
                      {row => (
                        <div class="space-y-1 rounded-xl border border-separator p-3 text-xs">
                          <p>
                            {row.type} · {row.app_version ? `${row.app_version} / ` : ''}
                            {row.version} · {row.version_name} · channelId={row.channel_id}
                          </p>
                          {row.assethash && <p class="break-all font-mono">{row.assethash}</p>}
                        </div>
                      )}
                    </For>
                  </div>
                )}
                {result().diff_ready === false ? (
                  <p class="text-sm text-warning">{result().diff_error}</p>
                ) : (
                  <>
                    <Badge tone={result().has_update ? 'accent' : 'success'}>
                      {result().has_update ? '资源清单存在差异' : '本地与官方清单一致'}
                    </Badge>
                    <div class="grid grid-cols-3 gap-3 text-center text-sm">
                      <p>
                        新增 / 移除
                        <br />
                        <strong>
                          +{result().diff_summary.added_count} / -{result().diff_summary.removed_count}
                        </strong>
                      </p>
                      <p>
                        变更对象
                        <br />
                        <strong>{result().diff_summary.modified_count}</strong>
                      </p>
                      <p>
                        差量体积
                        <br />
                        <strong>{result().diff_summary.total_download_mb} MB</strong>
                      </p>
                    </div>
                    <p class="text-xs text-muted">
                      总计比对 {result().total_remote_assets.toLocaleString()}{' '}
                      项。清单一致时仍可在下载管理检查本地资产是否缺失。
                    </p>
                  </>
                )}
              </>
            )}
          </Show>
        </div>
      </Dialog>
    </>
  )
}
