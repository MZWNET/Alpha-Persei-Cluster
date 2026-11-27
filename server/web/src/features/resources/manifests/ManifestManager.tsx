import type { EnqueuedDownload, ResourceDistributionData, ResourcePlatform } from '../../../api/resources'
import type { JSX } from '@solidjs/web'
import { createSignal } from 'solid-js'
import { DistributionPresets } from './DistributionPresets'
import { ManifestGenerator } from './ManifestGenerator'
import { ManifestLibrary } from './ManifestLibrary'

export function ResourceManifestManager(props: {
  data: ResourceDistributionData
  onSaved: (data: ResourceDistributionData) => void
  onQueued: (result: EnqueuedDownload) => void
  disabled: boolean
  downloadControls: JSX.Element
}) {
  const [filter, setFilter] = createSignal<ResourcePlatform>('pc')
  const [generator, setGenerator] = createSignal(false)
  const [generatorPlatform, setGeneratorPlatform] = createSignal<ResourcePlatform>('pc')
  const [generatorBase, setGeneratorBase] = createSignal('')
  const [libraryError, setLibraryError] = createSignal('')
  const [libraryNotice, setLibraryNotice] = createSignal('')

  const openGenerator = (platform: ResourcePlatform, base = '') => {
    setGeneratorPlatform(platform)
    setGeneratorBase(base)
    setGenerator(true)
  }

  return (
    <>
      <DistributionPresets
        data={props.data}
        onSaved={props.onSaved}
        onQueued={props.onQueued}
        disabled={props.disabled}
        downloadControls={props.downloadControls}
      />
      <ManifestLibrary
        data={props.data}
        filter={filter()}
        onFilterChange={setFilter}
        onSaved={props.onSaved}
        onGenerate={openGenerator}
        disabled={props.disabled}
        onError={setLibraryError}
        onNotice={setLibraryNotice}
      />
      <ManifestGenerator
        open={generator()}
        onClose={() => setGenerator(false)}
        data={props.data}
        platform={generatorPlatform()}
        baseId={generatorBase()}
        onGenerated={props.onSaved}
        disabled={props.disabled}
      />
      {libraryError() && (
        <p role="alert" class="text-sm text-danger">
          {libraryError()}
        </p>
      )}
      {libraryNotice() && (
        <p role="status" class="text-sm text-success">
          {libraryNotice()}
        </p>
      )}
    </>
  )
}
