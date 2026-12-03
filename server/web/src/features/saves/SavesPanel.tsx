import type { SaveEntry, SaveOptions } from '../../api/saves'
import type { SavePreviewData } from './SavePreview'
import { Plus, RefreshCw } from '@lucide/solid'
import { createSignal, Show } from 'solid-js'
import { createSave, deleteSave, renameSave } from '../../api/saves'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { errorMessage } from '../../lib/errors'
import { applySavePreset, changeSaveOptions, matchSavePreset, saveFormError, saveFormPayload } from '../../lib/saveForm'
import { useServer } from '../../state/server'
import { SaveCatalog } from './SaveCatalog'
import { SaveForm } from './SaveForm'
import { DeleteSaveDialog, RenameSaveDialog, SavePreview } from './SavePreview'

const initialOptions: SaveOptions = {
  level: 1,
  skip_intro: false,
  skip_feature_guides: false,
  clear_through: null,
  noob_tasks_ready: false,
  support_mail: true,
}

export default function SavesPanel() {
  const server = useServer()
  const [options, setOptions] = createSignal<SaveOptions>(initialOptions)
  const [name, setName] = createSignal('')
  const [explicitCustom, setExplicitCustom] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [message, setMessage] = createSignal('')
  const [preview, setPreview] = createSignal<SavePreviewData | null>(null)
  const [removing, setRemoving] = createSignal<SaveEntry | null>(null)
  const [deleting, setDeleting] = createSignal(false)
  const [deleteError, setDeleteError] = createSignal('')
  const [renaming, setRenaming] = createSignal<SaveEntry | null>(null)
  const [newName, setNewName] = createSignal('')
  const [renameError, setRenameError] = createSignal('')

  const preset = () => matchSavePreset(options(), server.savePresets(), explicitCustom())
  const customEditing = () => preset() === 'custom'
  const formError = () => saveFormError(options(), name())

  const change = (patch: Partial<SaveOptions>) => {
    setOptions(current => changeSaveOptions(current, patch, customEditing()))
    setPreview(null)
  }

  const changePreset = (key: string) => {
    if (key === 'custom') {
      setExplicitCustom(true)
      return
    }
    const found = server.savePresets().find(row => row.key === key)
    if (found) {
      setExplicitCustom(false)
      setOptions(current => applySavePreset(current, found.options))
      setPreview(null)
    }
  }

  const submit = async (isPreview: boolean) => {
    if (busy() || formError()) return
    setBusy(true)
    setMessage('')
    try {
      const res = await createSave(saveFormPayload(name(), options(), isPreview, customEditing()))
      if (isPreview) {
        setPreview(res.data as SavePreviewData)
      } else {
        const data = res.data
        const filename = typeof data?.filename === 'string' && data.filename ? data.filename : '新存档'
        const uid = typeof data?.uid === 'number' ? data.uid : null
        setMessage(`已创建 ${filename}${uid === null ? '' : `，UID ${uid}`}。可在游戏选区列表进入。`)
        await server.refreshSaves()
      }
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    const target = removing()
    if (!target || deleting()) return
    setDeleting(true)
    setDeleteError('')
    setMessage('')
    try {
      const { data } = await deleteSave(target)
      setRemoving(null)
      setMessage(`已备份「${target.name}」并移入${data.destination}。`)
      await server.refreshSaves().catch(() => undefined)
    } catch (error) {
      setDeleteError(errorMessage(error, '存档回收失败'))
    } finally {
      setDeleting(false)
    }
  }

  const rename = async (stem: string) => {
    const target = renaming()
    if (!target || busy()) return
    setBusy(true)
    setRenameError('')
    try {
      const { data } = await renameSave(target, stem)
      const selected = server.selectedSave() === target.filename
      setRenaming(null)
      await server.refreshSaves()
      if (selected) server.selectSave(data.filename)
      setMessage(`已将「${target.name}」重命名为「${data.name}」。`)
    } catch (error) {
      setRenameError(errorMessage(error, '存档重命名失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="space-y-5">
      <PageHeader
        title="存档管理"
        description="选择存档后，控制面板各页与 API 配置跟随切换。进入游戏时，在选区界面选择对应存档。"
        actions={
          <Button
            variant="secondary"
            disabled={server.saveCatalogLoading()}
            loading={server.saveCatalogLoading()}
            onClick={() => {
              void server.refreshSaves().catch(error => setMessage(errorMessage(error)))
            }}
          >
            {!server.saveCatalogLoading() && <RefreshCw class="size-4" />}刷新
          </Button>
        }
      />
      <Show when={message()}>
        <p role="status" class="whitespace-pre-wrap rounded-xl bg-accent-soft p-3 text-sm text-accent-soft-foreground">
          {message()}
        </p>
      </Show>
      <SaveCatalog
        saves={server.saves()}
        selectedSave={server.selectedSave()}
        busy={busy()}
        deleting={deleting()}
        catalogLoading={server.saveCatalogLoading()}
        onSelect={filename => server.selectSave(filename)}
        onRequestRename={save => {
          setRenameError('')
          setNewName(save.name)
          setRenaming(save)
        }}
        onRequestDelete={save => {
          setDeleteError('')
          setRemoving(save)
        }}
      />
      <RenameSaveDialog
        renaming={renaming()}
        draft={newName()}
        busy={busy()}
        renameError={renameError()}
        onDraftChange={setNewName}
        onClose={() => setRenaming(null)}
        onConfirm={stem => void rename(stem)}
      />
      <DeleteSaveDialog
        removing={removing()}
        deleting={deleting()}
        deleteError={deleteError()}
        onClose={() => setRemoving(null)}
        onConfirm={() => void remove()}
      />
      <Card class="space-y-4 p-5">
        <h2 class="flex items-center gap-2 font-semibold text-foreground">
          <Plus class="size-4" />
          生成新存档
        </h2>
        <SaveForm
          presets={server.savePresets()}
          preset={preset()}
          options={options()}
          name={name()}
          customEditing={customEditing()}
          formError={formError()}
          busy={busy()}
          onPresetChange={changePreset}
          onNameChange={setName}
          onOptionsChange={change}
          onSubmitPreview={() => void submit(true)}
          onSubmitCreate={() => void submit(false)}
        />
        <SavePreview preview={preview()} />
      </Card>
    </div>
  )
}
