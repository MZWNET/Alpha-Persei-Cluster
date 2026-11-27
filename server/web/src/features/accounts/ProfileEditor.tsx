import type { AccountProfileData } from '../../api/account'
import { Ban, Check, PenLine, ShieldCheck, User } from '@lucide/solid'
import { For, Show, createEffect, createSignal } from 'solid-js'
import { resolveAssetUrl, DEFAULT_ACCOUNT_UID } from '../../api/client'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { avatarAssetPath } from '../../lib/avatarAssets'

const monthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

export function ProfileEditor(props: {
  profile: AccountProfileData | null
  profileLoading: boolean
  activeUid: number
  isOnline: boolean
  actionMsg: string | null
  actionError: string | null
  onSaveNick: (nick: string) => Promise<boolean>
  onSaveSign: (sign: string) => Promise<boolean>
  onSaveBirthday: (month: number, day: number) => Promise<boolean>
  onOpenAvatarPicker: () => void
  birthdayMonth: number
  birthdayDay: number
  setBirthdayMonth: (month: number) => void
  setBirthdayDay: (day: number) => void
  birthdaySaving: boolean
}) {
  const [editingNick, setEditingNick] = createSignal(false)
  const [nickInput, setNickInput] = createSignal('')
  const [editingSign, setEditingSign] = createSignal(false)
  const [signInput, setSignInput] = createSignal('')
  const [editingBirthday, setEditingBirthday] = createSignal(false)

  createEffect(
    () => props.activeUid,
    () => {
      setEditingBirthday(false)
    },
  )

  const accountBirthday = () => (props.profile?.uid === props.activeUid ? props.profile?.birthday : undefined)
  const canClearBirthday = () => !!(accountBirthday()?.month || props.profile?.birthday_invalid)
  const avatarId = () => props.profile?.avatar_id || props.profile?.portrait || 2200106
  const frameId = () => props.profile?.icon_frame_id || props.profile?.icon_frame || 2935

  const startEditNick = () => {
    setNickInput(props.profile?.nickname || props.profile?.nick || '海拉')
    setEditingNick(true)
  }

  const startEditSign = () => {
    setSignInput(props.profile?.sign ?? '')
    setEditingSign(true)
  }

  const startEditBirthday = () => {
    props.setBirthdayMonth(accountBirthday()?.month || 1)
    props.setBirthdayDay(accountBirthday()?.day || 1)
    setEditingBirthday(true)
  }

  const saveNick = async () => {
    if (!nickInput().trim()) return
    if (await props.onSaveNick(nickInput().trim())) setEditingNick(false)
  }

  const saveSign = async () => {
    if (await props.onSaveSign(signInput().trim())) setEditingSign(false)
  }

  const saveBirthday = async () => {
    const ok = await props.onSaveBirthday(props.birthdayMonth, props.birthdayDay)
    if (ok) setEditingBirthday(false)
  }

  return (
    <div class="space-y-4">
      <Show when={props.actionMsg}>
        {msg => (
          <div
            role="status"
            class="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success-soft-foreground"
          >
            <Check class="size-4 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>
      <Show when={props.actionError}>
        {error => (
          <div
            role="alert"
            class="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger-soft-foreground"
          >
            <Ban class="size-4 shrink-0" />
            <span>{error()}</span>
          </div>
        )}
      </Show>

      <Card class="p-6">
        <div class="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex items-center gap-5">
            <IconButton
              label="更换头像"
              variant="ghost"
              class="group relative size-20 shrink-0 p-0"
              onClick={props.onOpenAvatarPicker}
            >
              <div class="absolute inset-1.5 flex size-[68px] items-center justify-center rounded-full border border-separator/60 bg-surface-secondary text-muted shadow-inner">
                <User class="size-8 opacity-60" />
              </div>
              <img
                src={resolveAssetUrl(avatarAssetPath(avatarId()))}
                alt="当前头像"
                class="absolute inset-1.5 size-[68px] rounded-full object-cover shadow-inner transition-transform duration-[var(--duration-base)] group-hover:scale-95"
                onLoad={e => {
                  e.currentTarget.style.opacity = '1'
                }}
                onError={e => {
                  e.currentTarget.style.opacity = '0'
                }}
              />
              <img
                src={resolveAssetUrl(`extracted_assets/avatars/frames/${frameId()}.png`)}
                alt="当前头像框"
                class="pointer-events-none absolute inset-0 size-full object-contain"
                onError={e => {
                  e.currentTarget.style.opacity = '0'
                }}
              />
              <div class="absolute inset-1.5 flex size-[68px] items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity duration-[var(--duration-base)] group-hover:opacity-100">
                <span class="text-[10px] font-medium text-white">更换</span>
              </div>
            </IconButton>

            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-2">
                <Show
                  when={editingNick()}
                  fallback={
                    <>
                      <span class="text-lg font-bold text-foreground">
                        {props.profile?.nickname || props.profile?.nick || '海拉'}
                      </span>
                      <IconButton label="修改昵称" variant="ghost" onClick={startEditNick}>
                        <PenLine class="size-3.5" />
                      </IconButton>
                    </>
                  }
                >
                  <div class="flex items-center gap-1.5">
                    <Input
                      value={nickInput()}
                      class="w-44"
                      placeholder="输入新昵称"
                      onInput={e => setNickInput(e.currentTarget.value)}
                    />
                    <Button size="sm" variant="secondary" onClick={() => void saveNick()}>
                      保存
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingNick(false)}>
                      取消
                    </Button>
                  </div>
                </Show>

                <Badge tone="accent">UID: {props.activeUid || DEFAULT_ACCOUNT_UID}</Badge>
                <Badge tone="success">Lv.{props.profile?.level || 93}</Badge>
              </div>

              <div class="flex items-center gap-2 text-xs text-muted">
                <Show
                  when={editingSign()}
                  fallback={
                    <>
                      <span class="max-w-md truncate">{props.profile?.sign || '暂无签名'}</span>
                      <IconButton label="修改签名" variant="ghost" onClick={startEditSign}>
                        <PenLine class="size-3" />
                      </IconButton>
                    </>
                  }
                >
                  <div class="flex items-center gap-1.5">
                    <Input
                      value={signInput()}
                      class="w-72"
                      placeholder="个性签名..."
                      onInput={e => setSignInput(e.currentTarget.value)}
                    />
                    <Button size="sm" variant="secondary" onClick={() => void saveSign()}>
                      保存
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingSign(false)}>
                      取消
                    </Button>
                  </div>
                </Show>
              </div>

              <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>生日</span>
                <Show
                  when={editingBirthday()}
                  fallback={
                    <>
                      <span>
                        {!accountBirthday()
                          ? '—'
                          : props.profile?.birthday_invalid
                            ? '需重新设置'
                            : accountBirthday()!.month
                              ? `${accountBirthday()!.month}月${accountBirthday()!.day}日`
                              : '未设置'}
                      </span>
                      <IconButton
                        label="修改生日"
                        variant="ghost"
                        disabled={!accountBirthday() || props.profileLoading || props.birthdaySaving || !props.isOnline}
                        onClick={startEditBirthday}
                      >
                        <PenLine class="size-3" />
                      </IconButton>
                    </>
                  }
                >
                  <select
                    aria-label="生日月份"
                    class="rounded-lg border border-separator bg-surface px-2 py-1 text-foreground"
                    value={props.birthdayMonth}
                    disabled={props.birthdaySaving}
                    onChange={e => {
                      const month = Number(e.currentTarget.value)
                      props.setBirthdayMonth(month)
                      props.setBirthdayDay(Math.min(props.birthdayDay, monthDays[month - 1]!))
                    }}
                  >
                    {Array.from({ length: 12 }, (_, i) => (
                      <option value={i + 1}>{i + 1}月</option>
                    ))}
                  </select>
                  <select
                    aria-label="生日日期"
                    class="rounded-lg border border-separator bg-surface px-2 py-1 text-foreground"
                    value={props.birthdayDay}
                    disabled={props.birthdaySaving}
                    onChange={e => props.setBirthdayDay(Number(e.currentTarget.value))}
                  >
                    {Array.from({ length: monthDays[props.birthdayMonth - 1]! }, (_, i) => (
                      <option value={i + 1}>{i + 1}日</option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={props.birthdaySaving}
                    onClick={() => void saveBirthday()}
                  >
                    {props.birthdaySaving ? '保存中…' : '保存生日'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={props.birthdaySaving}
                    onClick={() => setEditingBirthday(false)}
                  >
                    取消
                  </Button>
                  <Show when={canClearBirthday()}>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={props.birthdaySaving}
                      onClick={() => void props.onSaveBirthday(0, 0)}
                    >
                      清除生日
                    </Button>
                  </Show>
                </Show>
              </div>
            </div>
          </div>

          <div class="flex flex-col items-start gap-1.5 rounded-2xl bg-surface-secondary/50 px-4 py-2.5 lg:items-center">
            <div class="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <span>当前佩戴称号</span>
              <span class="font-mono text-xs text-foreground/70">
                ({props.profile?.profile_tags ? Math.min(3, props.profile.profile_tags.length) : 0}/3)
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Show
                when={props.profile?.profile_tags && props.profile.profile_tags.length > 0}
                fallback={<span class="text-xs text-muted">暂未佩戴任何称号</span>}
              >
                <For each={props.profile?.profile_tags?.slice(0, 3) || []}>
                  {tag => <Badge tone="accent">{tag.name}</Badge>}
                </For>
              </Show>
            </div>
          </div>

          <div class="flex items-center gap-3 self-end lg:self-center">
            <Button size="sm" variant="secondary" class="gap-1.5" onClick={props.onOpenAvatarPicker}>
              <ShieldCheck class="size-4 text-accent" />
              更换头像
            </Button>
            <Badge tone="default">沙盒主控档案</Badge>
          </div>
        </div>
      </Card>
    </div>
  )
}
