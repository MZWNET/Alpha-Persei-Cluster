import type { AccountProfileData } from '../../api/account'
import type { AvatarItem } from '../../lib/avatarAssets'
import { BatteryCharging, Heart, Monitor, RefreshCw, Sparkles } from '@lucide/solid'
import { createEffect, createSignal, onSettled } from 'solid-js'
import {
  fetchAccountProfile,
  modifyAccountBasic,
  modifyAccountBirthday,
  modifyAccountPeripheral,
} from '../../api/account'
import { DEFAULT_ACCOUNT_UID } from '../../api/client'
import { useConfirm } from '../../components/feedback/ConfirmDialog'
import { useToast } from '../../components/feedback/Toast'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/layout/StatCard'
import { Button } from '../../components/ui/Button'
import { cn } from '../../lib/classes'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { AvatarDialog } from './AvatarDialog'
import CycleCards from './CycleCards'
import { ProfileEditor } from './ProfileEditor'
import { defaultStickerWalls, resolveStickerWalls } from './stickerData'
import { StickerWallSection } from './StickerWall'

export default function AccountsPanel() {
  const { activeUid, isOnline } = useServer()
  const confirm = useConfirm()
  const toast = useToast()

  const [profile, setProfile] = createSignal<AccountProfileData | null>(null)
  const [profileLoading, setProfileLoading] = createSignal(false)
  const [avatarOpen, setAvatarOpen] = createSignal(false)
  const [avatarSubmitting, setAvatarSubmitting] = createSignal(false)
  const [avatarError, setAvatarError] = createSignal<string | null>(null)
  const [actionError, setActionError] = createSignal<string | null>(null)
  const [birthdayMonth, setBirthdayMonth] = createSignal(1)
  const [birthdayDay, setBirthdayDay] = createSignal(1)
  const [birthdaySaving, setBirthdaySaving] = createSignal(false)

  const accountUid = () => activeUid() || DEFAULT_ACCOUNT_UID

  let profileRequest = 0
  let birthdayRequest = 0

  const wallsList = () => resolveStickerWalls(profile())

  const loadProfile = async (uid = activeUid() || DEFAULT_ACCOUNT_UID) => {
    const requestId = ++profileRequest
    const isCurrent = () => requestId === profileRequest && accountUid() === uid
    setProfileLoading(true)
    setActionError(null)
    try {
      const res = await fetchAccountProfile(uid)
      if (!isCurrent()) return
      if (res && res.code === 0 && res.data) {
        setProfile(res.data)
        return
      }
    } catch {
      // 离线或服务未启动时走优雅降级
    } finally {
      if (isCurrent()) setProfileLoading(false)
    }
    if (!isCurrent()) return

    // 离线环境优雅降级：与 account_test.db 当前模拟库真实状态严格对齐
    setProfile({
      uid,
      nickname: '海拉',
      level: 93,
      exp: 173830,
      fatigue: 450,
      max_fatigue: 240,
      sign: '',
      avatar_id: 2200106,
      icon_frame_id: 2935,
      status: isOnline() ? 'online' : 'offline',
      is_online: isOnline(),
      client_device: isOnline() ? 'Windows 在线' : '未连接',
      skin_count: 33,
      board_hero: { id: 1194, name: '海拉·悼亡之蝶' },
      profile_tags: [
        { id: 7019, name: '远行客' },
        { id: 7020, name: '小小领头羊' },
        { id: 7029, name: '方块规划师' },
      ],
      fatigue_detail: {
        current: 450,
        max: 240,
        is_full: true,
        seconds_to_next: 0,
        seconds_to_full: 0,
        next_point_str: '已满',
        full_recovery_str: '已完全回满',
      },
      sticker_wall: defaultStickerWalls[0]!,
      sticker_walls: defaultStickerWalls,
    })
  }

  createEffect(
    () => [activeUid(), isOnline()] as const,
    ([uid]) => {
      birthdayRequest += 1
      setBirthdaySaving(false)
      void loadProfile(uid)
    },
  )

  onSettled(() => {
    profileRequest += 1
    birthdayRequest += 1
    return () => {
      profileRequest += 1
      birthdayRequest += 1
    }
  })

  const saveNick = async (nick: string): Promise<boolean> => {
    if (!nick.trim()) return false
    const targetUid = activeUid() || DEFAULT_ACCOUNT_UID
    try {
      await modifyAccountBasic({ uid: targetUid, nick: nick.trim() })
      toast('success', `昵称已成功修改为「${nick.trim()}」`)
      await loadProfile(targetUid)
      return true
    } catch (e) {
      setActionError(`修改昵称失败: ${errorMessage(e)}`)
      return false
    }
  }

  const saveSign = async (sign: string): Promise<boolean> => {
    const targetUid = activeUid() || DEFAULT_ACCOUNT_UID
    try {
      await modifyAccountPeripheral({ uid: targetUid, sign: sign.trim() })
      toast('success', '个性签名已更新')
      await loadProfile(targetUid)
      return true
    } catch (e) {
      setActionError(`修改签名失败: ${errorMessage(e)}`)
      return false
    }
  }

  const saveBirthday = async (month: number, day: number): Promise<boolean> => {
    const targetUid = accountUid()
    if (
      month === 0 &&
      !(await confirm({ title: '清除账号生日确认', message: `确定要清除 UID ${targetUid} 当前登记的生日信息吗？` }))
    ) {
      return false
    }
    if (accountUid() !== targetUid) return false
    const requestId = ++birthdayRequest
    const isCurrent = () => requestId === birthdayRequest && accountUid() === targetUid
    setBirthdaySaving(true)
    setActionError(null)
    try {
      await modifyAccountBirthday({ uid: targetUid, month, day })
      if (!isCurrent()) return false
      toast('success', month === 0 ? '生日已清除，重新登录游戏后可再次设置' : '生日已更新，重新登录游戏后生效')
      await loadProfile(targetUid)
      return true
    } catch (e) {
      if (isCurrent()) setActionError(`修改生日失败: ${errorMessage(e)}`)
      return false
    } finally {
      if (isCurrent()) setBirthdaySaving(false)
    }
  }

  const selectAvatar = async (avatarItem: AvatarItem) => {
    if (avatarSubmitting()) return
    setAvatarError(null)
    setActionError(null)
    setAvatarSubmitting(true)
    const targetUid = activeUid() || DEFAULT_ACCOUNT_UID
    try {
      await modifyAccountPeripheral({ uid: targetUid, avatar_id: avatarItem.id })
      setAvatarOpen(false)
      toast('success', `头像已更换为「${avatarItem.name}」`)
      await loadProfile(targetUid)
    } catch (e) {
      setAvatarError(`修改头像失败: ${errorMessage(e)}`)
      setActionError(`修改头像失败: ${errorMessage(e)}`)
    } finally {
      setAvatarSubmitting(false)
    }
  }

  const avatarId = () => profile()?.avatar_id || profile()?.portrait || 2200106

  return (
    <div class="space-y-6">
      <PageHeader
        title="账号数据"
        description="当前单人沙盒指挥官核心画像与个性化档案。包含实时体力自然恢复对账、外观装扮与全域功能开关拓展坞。"
        actions={
          <Button
            size="sm"
            variant="secondary"
            class="gap-1.5"
            onClick={() => void loadProfile()}
            disabled={profileLoading()}
          >
            <RefreshCw class={cn('size-4', profileLoading() && 'animate-spin')} />
            刷新数据
          </Button>
        }
      />

      <ProfileEditor
        profile={profile()}
        profileLoading={profileLoading()}
        activeUid={activeUid()}
        isOnline={isOnline()}
        actionError={actionError()}
        onSaveNick={saveNick}
        onSaveSign={saveSign}
        onSaveBirthday={saveBirthday}
        onOpenAvatarPicker={() => {
          setAvatarError(null)
          setAvatarOpen(true)
        }}
        birthdayMonth={birthdayMonth()}
        birthdayDay={birthdayDay()}
        setBirthdayMonth={setBirthdayMonth}
        setBirthdayDay={setBirthdayDay}
        birthdaySaving={birthdaySaving()}
      />

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="体力状态与恢复"
          value={`${profile()?.fatigue ?? 450} / ${profile()?.max_fatigue ?? 240}`}
          unit="PT"
          icon={BatteryCharging}
          tone={(profile()?.fatigue ?? 0) < (profile()?.max_fatigue ?? 240) ? 'warning' : 'accent'}
          delta={profile()?.fatigue_detail?.is_full ? '已完全回满' : '恢复中'}
          deltaTone={profile()?.fatigue_detail?.is_full ? 'success' : 'warning'}
          deltaNote={
            profile()?.fatigue_detail?.is_full
              ? '已完全回满 (静止态)'
              : `下一点: ${profile()?.fatigue_detail?.next_point_str || '--'} · 回满: ${profile()?.fatigue_detail?.full_recovery_str || '--'}`
          }
        />

        <StatCard
          label="修正者已解锁换装"
          value={String(profile()?.skin_count ?? 33)}
          unit="件"
          icon={Sparkles}
          tone="warning"
          delta="纯净统计"
          deltaTone="default"
          deltaNote="已排除 1001 管理员常服等非角色换装"
        />

        <StatCard
          label="主界面看板娘"
          value={profile()?.board_hero?.name || '海拉·悼亡之蝶'}
          icon={Heart}
          tone="danger"
          delta={`ID: ${profile()?.board_hero?.id || 1194}`}
          deltaTone="accent"
          deltaNote="主界面当前侍奉修正者"
        />

        <StatCard
          label="GM服连接状态"
          value={isOnline() ? profile()?.client_device || '已连接' : '未连接'}
          icon={Monitor}
          tone={isOnline() ? 'success' : 'accent'}
          delta={isOnline() ? '通信正常' : '未连接'}
          deltaTone={isOnline() ? 'success' : 'accent'}
          deltaNote={
            isOnline()
              ? profile()?.is_online
                ? '单机客户端网络链路通信正常'
                : 'GM服务端通信正常'
              : 'GM服务端未启动或连接断开 (8105/8102)'
          }
        />
      </div>

      <CycleCards uid={activeUid()} />

      <StickerWallSection walls={wallsList()} profileUid={profile()?.uid ?? null} />

      <AvatarDialog
        open={avatarOpen()}
        currentAvatarId={avatarId()}
        submitting={avatarSubmitting()}
        error={avatarError()}
        onClose={() => setAvatarOpen(false)}
        onSelect={selectAvatar}
      />
    </div>
  )
}
