import { GeneralSettings } from './GeneralSettings'
import { MaintenanceActions } from './MaintenanceActions'
import { SkinSettings } from './SkinSettings'

export default function SettingsPanel() {
  return (
    <div class="relative space-y-6">
      <GeneralSettings>
        <SkinSettings />
      </GeneralSettings>
      <MaintenanceActions />
    </div>
  )
}
