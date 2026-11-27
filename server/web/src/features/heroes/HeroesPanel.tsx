import type { HeroEntry, HeroFullDetail, HeroStatsData } from '../../api/heroes'
import type { FilterType, SortField, SortOrder } from './catalog'
import type { ServantPreview } from './ServantPreviewDialog'
import { Users, Heart, Star, Award, CircleAlert } from '@lucide/solid'
import { Show, createEffect, createMemo, createSignal } from 'solid-js'
import { fetchHeroesList, fetchHeroDetail } from '../../api/heroes'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/layout/StatCard'
import { errorMessage } from '../../lib/errors'
import { useServer } from '../../state/server'
import { initialHeroIdFromUrl, initialSubTabFromUrl } from './catalog'
import { HeroDetail } from './HeroDetail'
import { HeroList } from './HeroList'
import { ServantPreviewDialog } from './ServantPreviewDialog'

export default function HeroesPanel() {
  const server = useServer()

  const [stats, setStats] = createSignal<HeroStatsData | null>(null)
  const [heroes, setHeroes] = createSignal<HeroEntry[]>([])
  const [loadError, setLoadError] = createSignal('')
  const [selectedHeroId, setSelectedHeroId] = createSignal<number | null>(initialHeroIdFromUrl())
  const [activeSubTab, setActiveSubTab] = createSignal(initialSubTabFromUrl())
  const [detail, setDetail] = createSignal<HeroFullDetail | null>(null)
  const [previewServant, setPreviewServant] = createSignal<ServantPreview | null>(null)
  const [keyword, setKeyword] = createSignal('')
  const [filterType, setFilterType] = createSignal<FilterType>('all')
  const [sortField, setSortField] = createSignal<SortField>('pinyin')
  const [sortOrder, setSortOrder] = createSignal<SortOrder>('asc')

  let listRequest = 0
  let detailRequest = 0

  createEffect(
    () => ({ activeUid: server.activeUid(), isOnline: server.isOnline() }),
    ({ activeUid, isOnline }) => {
      const request = ++listRequest
      if (!isOnline) {
        setStats(null)
        setHeroes([])
        return
      }
      fetchHeroesList(activeUid)
        .then(res => {
          if (request !== listRequest) return
          if (res.code !== 0) throw new Error(res.msg || '获取角色状态失败')
          if (res.data) {
            setHeroes(res.data.heroes)
            if (res.data.stats) {
              setStats(res.data.stats)
            }
            setLoadError('')
          }
        })
        .catch(err => {
          if (request === listRequest) {
            setStats(null)
            setHeroes([])
            setLoadError(errorMessage(err, '获取角色状态失败'))
          }
        })
    },
  )

  const currentHero = createMemo(() => {
    const list = heroes()
    const selectedId = selectedHeroId()
    if (selectedId !== null) {
      const found = list.find(h => h.id === selectedId)
      if (found) return found
    }
    return list[0] ?? null
  })

  createEffect(
    () => ({ heroId: currentHero()?.id, activeUid: server.activeUid(), isOnline: server.isOnline() }),
    ({ heroId, activeUid, isOnline }) => {
      const request = ++detailRequest
      if (!isOnline || heroId === undefined) {
        setDetail(null)
        return
      }
      setDetail(null)
      fetchHeroDetail(heroId, activeUid)
        .then(res => {
          if (request !== detailRequest) return
          if (res.code !== 0) throw new Error(res.msg || '获取修正者详情失败')
          if (res.data && res.data.hero_id === heroId && res.data.base && res.data.equips?.slots) {
            setDetail(res.data)
            setLoadError('')
          } else {
            setDetail(null)
          }
        })
        .catch(err => {
          if (request === detailRequest) {
            setDetail(null)
            setLoadError(errorMessage(err, '获取修正者详情失败'))
          }
        })
    },
  )

  const isReady = () => server.isOnline() && stats() !== null

  return (
    <div class="space-y-6">
      <PageHeader title="角色状态" description="修正者全图鉴名册、神系阵营分布、誓约羁绊与基础状态监控。" />
      <Show when={loadError()}>
        {error => (
          <div class="rounded-xl border border-warning/40 bg-warning-soft p-4 text-warning-soft-foreground">
            {error()}
          </div>
        )}
      </Show>

      <Show when={!server.isOnline()}>
        <div class="flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-soft/30 px-4 py-3 text-xs text-warning-soft-foreground">
          <CircleAlert class="size-4 shrink-0 text-warning" />
          <span class="font-medium">
            当前服务器暂未启动：控制台向下委派核心 Service 处理；请启动服务端以读取实时修正者状态。
          </span>
        </div>
      </Show>

      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          label="角色数量"
          value={isReady() ? String(stats()!.owned_count) : '当前服务器暂未启动'}
          unit={isReady() ? `/ ${stats()!.total_official}` : ''}
          icon={Users}
          tone={isReady() ? 'accent' : 'default'}
          delta={!isReady() ? '未启动' : stats()!.owned_count >= stats()!.total_official ? '全图鉴已满' : ''}
          deltaTone={!isReady() ? 'accent' : 'success'}
          deltaNote={!isReady() ? '待核心Service挂载' : ''}
        />
        <StatCard
          label="誓约角色数量"
          value={isReady() ? String(stats()!.oath_count) : '当前服务器暂未启动'}
          unit={isReady() ? '位' : ''}
          icon={Heart}
          tone={isReady() ? 'danger' : 'default'}
          delta={!isReady() ? '未启动' : stats()!.oath_count > 0 ? `${stats()!.oath_count} 结缔` : '暂无誓约'}
          deltaTone={!isReady() ? 'accent' : stats()!.oath_count > 0 ? 'danger' : 'default'}
          deltaNote={!isReady() ? '待oath_service挂载' : ''}
        />
        <StatCard
          label="收藏角色数量"
          value={isReady() ? String(stats()!.favorite_count) : '当前服务器暂未启动'}
          unit={isReady() ? '位' : ''}
          icon={Star}
          tone={isReady() ? 'warning' : 'default'}
          delta={!isReady() ? '未启动' : stats()!.favorite_count > 0 ? `${stats()!.favorite_count} 特别关注` : ''}
          deltaTone={!isReady() ? 'accent' : 'warning'}
          deltaNote={!isReady() ? '待hero_service挂载' : ''}
        />
        <StatCard
          label="欧米茄角色数量"
          value={isReady() ? String(stats()!.omega_count) : '当前服务器暂未启动'}
          unit={isReady() ? '位' : ''}
          icon={Award}
          tone={isReady() ? 'success' : 'default'}
          delta={!isReady() ? '未启动' : stats()!.omega_count > 0 ? `${stats()!.omega_count} 顶格巅峰` : ''}
          deltaTone={!isReady() ? 'accent' : 'success'}
          deltaNote={!isReady() ? '待突破模组就绪' : ''}
        />
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div class="space-y-3 lg:col-span-5 xl:col-span-4">
          <HeroList
            heroes={heroes()}
            stats={stats()}
            keyword={keyword()}
            filterType={filterType()}
            sortField={sortField()}
            sortOrder={sortOrder()}
            selectedHeroId={currentHero()?.id ?? null}
            onKeywordInput={setKeyword}
            onFilterChange={setFilterType}
            onSortFieldChange={setSortField}
            onToggleSortOrder={() => setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc')}
            onSelect={heroId => setSelectedHeroId(heroId)}
          />
        </div>

        <div class="space-y-4 lg:col-span-7 xl:col-span-8">
          <Show when={currentHero() && detail()} fallback={<div class="text-sm text-muted">暂无角色详情</div>}>
            <HeroDetail
              hero={currentHero()!}
              detail={detail()!}
              activeSubTab={activeSubTab()}
              onSubTabChange={setActiveSubTab}
              onPreviewServant={setPreviewServant}
            />
          </Show>
        </div>
      </div>

      <ServantPreviewDialog preview={previewServant()} onClose={() => setPreviewServant(null)} />
    </div>
  )
}
