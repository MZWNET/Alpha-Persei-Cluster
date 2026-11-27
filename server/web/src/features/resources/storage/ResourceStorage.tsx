import type { ResourceStorageData, ServerDirectoryData } from '../../../api/settings'
import { ArrowUp, FolderOpen, HardDrive } from '@lucide/solid'
import { For, createEffect, createSignal, Show } from 'solid-js'
import { browseResourceStorage, fetchResourceStorage, saveResourceStorage } from '../../../api/settings'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { Field, Input } from '../../../components/ui/Field'
import { errorMessage } from '../../../lib/errors'

export function ResourceStorage(props: { online: boolean }) {
  const [open, setOpen] = createSignal(false)
  const [data, setData] = createSignal<ResourceStorageData | null>(null)
  const [browser, setBrowser] = createSignal<ServerDirectoryData | null>(null)
  const [draft, setDraft] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [notice, setNotice] = createSignal('')

  const browse = async (path = '', select = true) => {
    setBusy(true)
    setError('')
    try {
      const result = await browseResourceStorage(path)
      if (result.code !== 0) throw new Error(result.msg)
      setBrowser(result.data)
      if (select && result.data.path) setDraft(result.data.path)
    } catch (e: unknown) {
      setError(errorMessage(e, '目录读取失败'))
    } finally {
      setBusy(false)
    }
  }

  createEffect(
    () => [open(), props.online] as const,
    ([isOpen, online]) => {
      if (!isOpen || !online) return
      setBusy(true)
      setError('')
      setNotice('')
      setBrowser(null)
      setData(null)
      let current = true
      void Promise.all([fetchResourceStorage(), browseResourceStorage()])
        .then(([status, listing]) => {
          if (!current) return
          if (status.code !== 0 || listing.code !== 0) throw new Error(status.msg || listing.msg)
          setData(status.data)
          setDraft(status.data.root || status.data.recommended_root)
          setBrowser(listing.data)
        })
        .catch((e: unknown) => {
          if (current) setError(errorMessage(e, '读取存储设置失败'))
        })
        .finally(() => {
          if (current) setBusy(false)
        })
      return () => {
        current = false
      }
    },
  )

  const save = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await saveResourceStorage(draft())
      if (result.code !== 0) throw new Error(result.msg)
      setData(result.data)
      setDraft(result.data.root)
      setNotice('已保存并生效，新文件写入此处，旧缓存继续可读。')
    } catch (e: unknown) {
      setError(errorMessage(e, '保存存储目录失败'))
    } finally {
      setBusy(false)
    }
  }

  const separator = () => (data()?.server_os === 'windows' ? '\\' : '/')
  const preview = () =>
    draft()
      .trim()
      .replace(/[\\/]+$/, '') || (draft().trim().startsWith('/') ? '/' : '')

  return (
    <>
      <Button variant="secondary" disabled={!props.online} onClick={() => setOpen(true)}>
        <FolderOpen class="size-4" />
        资源存储位置
      </Button>
      <Dialog
        open={open()}
        onClose={() => {
          if (!busy()) setOpen(false)
        }}
        title="资源存储位置"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={busy()} onClick={() => setOpen(false)}>
              关闭
            </Button>
            <Button
              variant="primary"
              disabled={
                busy() ||
                !props.online ||
                !data() ||
                data()!.overridden ||
                !draft().trim() ||
                (draft().trim() === data()!.root && data()!.root_selected)
              }
              onClick={() => void save()}
              loading={busy()}
            >
              <HardDrive class="size-4" />
              {busy() ? '处理中…' : '保存并应用'}
            </Button>
          </>
        }
      >
        <div class="space-y-4">
          <p class="text-sm text-muted">
            浏览的是服务器磁盘，文件保存在运行服务端的机器上。Windows默认推荐D盘，其次其他非系统盘；Linux可选择挂载目录。
          </p>
          <Field label="资源根目录（支持中文与空格）">
            <Input
              value={draft()}
              disabled={busy() || !data() || data()!.overridden}
              onInput={e => setDraft(e.currentTarget.value)}
            />
          </Field>
          <div class="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy() || !draft().trim()}
              onClick={() => void browse(draft())}
            >
              浏览此目录
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy() || !data()?.recommended_root || data()!.overridden}
              onClick={() => setDraft(data()!.recommended_root)}
            >
              使用推荐位置
            </Button>
            <Button size="sm" variant="ghost" disabled={busy()} onClick={() => void browse('', false)}>
              磁盘 / 挂载位置
            </Button>
          </div>
          <Show when={data() && !data()!.recommended_root}>
            <p class="text-sm text-warning">未找到可推荐的非系统盘，请自行选择服务器存储位置。</p>
          </Show>
          <Show when={data() && !data()!.root_selected && data()!.root}>
            <p class="text-xs text-muted">当前使用自动推荐位置，保存可将它固定为以后使用的目录。</p>
          </Show>
          <div class="space-y-2 rounded-xl border border-separator p-3">
            <div class="flex items-center justify-between gap-2">
              <p class="break-all text-xs text-muted">{browser()?.path || '服务器磁盘 / 挂载位置'}</p>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy() || browser()?.parent == null}
                onClick={() => void browse(browser()?.parent || '', Boolean(browser()?.parent))}
              >
                <ArrowUp class="size-3.5" />
                上一级
              </Button>
            </div>
            <div class="cp-scroll grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
              <For each={browser()?.directories}>
                {entry => (
                  <Button
                    variant="secondary"
                    class="h-auto min-h-9 justify-start whitespace-normal py-2 text-left"
                    disabled={busy()}
                    onClick={() => void browse(entry.path)}
                  >
                    <FolderOpen class="size-4 shrink-0" />
                    <span class="break-all">{entry.name}</span>
                  </Button>
                )}
              </For>
            </div>
            <Show when={browser() && !browser()!.directories.length}>
              <p class="text-xs text-muted">此目录没有可浏览的子文件夹，可直接保存为资源根目录。</p>
            </Show>
            <Show when={browser()?.truncated}>
              <p class="text-xs text-warning">目录较大，仅显示部分子目录；可直接输入完整路径。</p>
            </Show>
          </div>
          <div class="space-y-1 text-xs text-muted">
            <p class="font-medium text-foreground">保存后自动使用</p>
            <For each={['pc', 'android', 'ios']}>
              {p => (
                <p class="break-all">
                  {preview() ? `${preview() === '/' ? '' : preview()}${separator()}${p}` : `未选择 / ${p}`}
                </p>
              )}
            </For>
          </div>
          <p class="break-all text-xs text-muted">
            当前生效：{data()?.root || '未选择'}
            {data()?.free_bytes != null ? ` · 可用 ${(data()!.free_bytes! / 1024 ** 3).toFixed(1)} GiB` : ''}
          </p>
          <Show when={Boolean(data()?.read_roots.length)}>
            <p class="break-all text-xs text-muted">历史缓存只读：{data()!.read_roots.join('；')}</p>
          </Show>
          <Show when={data()?.overridden}>
            <p class="text-sm text-warning">当前由CDN环境变量指定目录，请移除覆盖并重启后修改。</p>
          </Show>
          {(error() || data()?.warning) && (
            <p role="alert" class="text-sm text-danger">
              {error() || data()?.warning}
            </p>
          )}
          {notice() && (
            <p role="status" class="text-sm text-success">
              {notice()}
            </p>
          )}
          <p class="text-xs text-muted">
            切换需要传输和索引空闲；不会搬迁或删除旧资源。目录不存在时，保存会创建根目录和三个平台子目录。
          </p>
        </div>
      </Dialog>
    </>
  )
}
