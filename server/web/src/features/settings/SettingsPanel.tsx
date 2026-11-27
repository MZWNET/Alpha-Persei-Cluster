import type { Tone } from '../../components/ui/tone'
import { createSignal, onSettled, Show } from 'solid-js'
import { Section } from '../../components/layout/Section'
import { Alert } from '../../components/ui/Alert'
import IDEContributorsGrid from './contributors/IDEContributorsGrid'
import ModelContributorsChart from './contributors/ModelContributorsChart'
import { GeneralSettings } from './GeneralSettings'
import { MaintenanceActions } from './MaintenanceActions'
import { RechargeSettings } from './RechargeSettings'

type SettingsToastTone = 'success' | 'warning' | 'danger' | 'info'
export type ShowSettingsToast = (tone: SettingsToastTone, text: string) => void

interface ToastMessage {
  tone: SettingsToastTone
  text: string
}

const toastDurationMs = 3500

function alertTone(tone: SettingsToastTone): Tone {
  return tone === 'info' ? 'accent' : tone
}

export default function SettingsPanel() {
  const [toastMessage, setToastMessage] = createSignal<ToastMessage | null>(null)
  const toastTimers = new Set<number>()

  const showToast: ShowSettingsToast = (tone, text) => {
    setToastMessage({ tone, text })
    const timer = window.setTimeout(() => {
      toastTimers.delete(timer)
      setToastMessage(current => (current?.text === text ? null : current))
    }, toastDurationMs)
    toastTimers.add(timer)
  }

  onSettled(() => () => {
    for (const timer of toastTimers) window.clearTimeout(timer)
    toastTimers.clear()
  })

  return (
    <div class="relative space-y-6">
      <Show when={toastMessage()}>
        {message => (
          <Alert
            tone={alertTone(message().tone)}
            class="fixed inset-x-4 top-4 z-50 border border-separator bg-surface/95 shadow-xl backdrop-blur-md sm:inset-x-auto sm:right-6 sm:top-6 sm:w-96"
          >
            {message().text}
          </Alert>
        )}
      </Show>

      <GeneralSettings showToast={showToast}>
        <RechargeSettings showToast={showToast} />
      </GeneralSettings>

      <MaintenanceActions showToast={showToast} />

      <Section
        title="参与本项目构建的模型"
        description="统计了本项目中所有参与设计、问题解决、思路讨论、数据搜集、素材整理的模型贡献者，并按照贡献大小进行排名。没有他们，项目可能根本不会存在。"
      >
        <ModelContributorsChart />
      </Section>

      <Section
        title="参与本项目构建的 IDE 与工程环境"
        description="记录了在项目逆向工程、协议分析、底层调试、引擎解构、原生应用构建及智能体结对编码中发挥核心作用的 20 款关键工具与工作台，排名不分先后。"
      >
        <IDEContributorsGrid />
      </Section>
    </div>
  )
}
