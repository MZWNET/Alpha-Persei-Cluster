import type { StickerItem, StickerWall } from '../../api/account'
import stickersCatalog from '../../data/stickersCatalog.json'

const stickerMetaById = stickersCatalog.stickers as Record<string, { width_pct?: number; desc?: string }>
const backgroundMetaById = stickersCatalog.backgrounds as Record<string, { width?: number; height?: number }>

// 预置 8 大官方背景画卷完整数据，支持离线或连线模式下完整无缝翻页浏览
export const defaultStickerWalls: StickerWall[] = [
  {
    page_id: 4007,
    page_name: '混乱城际线',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——错综复杂的秘密都市，暂得安宁的栖息之所。',
    foreground: 0,
    is_active: true,
    total_stickers: 5,
    stickers: [
      {
        id: 3053,
        name: '主题餐厅',
        desc: '记录了过往美好的贴纸，可以在贴纸页面中查看展示。\n——若是雨变成糖果，房子变成蛋糕，那么茶杯会变成朋友吗？',
        rare: 5,
        location_x: 1411,
        location_y: 2745,
        scale: 5000,
        layer: 1,
        rotate: 0,
      },
      {
        id: 3055,
        name: '梦醒之人',
        desc: '记录了过往美好的贴纸，可以在贴纸页面中查看展示。\n——小昙，我们能去更远的地方了。',
        rare: 5,
        location_x: 3013,
        location_y: 2927,
        scale: 5000,
        layer: 2,
        rotate: 0,
      },
      {
        id: 3054,
        name: '摩天轮',
        desc: '记录了过往美好的贴纸，可以在贴纸页面中查看展示。\n——摩天轮的灯映在脸上，狭小的空间里只能看见你和我，很安心。',
        rare: 5,
        location_x: 7066,
        location_y: 4816,
        scale: 5000,
        layer: 3,
        rotate: 0,
      },
      {
        id: 3052,
        name: '音像摊',
        desc: '记录了过往美好的贴纸，可以在贴纸页面中查看展示。\n——留声机像旋转木马，转起来，就会有音乐。',
        rare: 5,
        location_x: 4652,
        location_y: 1676,
        scale: 5000,
        layer: 4,
        rotate: 0,
      },
      {
        id: 3051,
        name: '露天影院',
        desc: '记录了过往美好的贴纸，可以在贴纸页面中查看展示。\n——遇到错误的时候，就倒带重来，总会抵达结局。',
        rare: 5,
        location_x: 8813,
        location_y: 1843,
        scale: 5000,
        layer: 5,
        rotate: 0,
      },
    ],
  },
  {
    page_id: 4001,
    page_name: '游乐园',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——充满了欢声笑语的游乐园。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4002,
    page_name: '虚拟战术室',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——用于战术模拟与数据推演的虚拟空间。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4003,
    page_name: '曙光夏日',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——盛夏乐园，浪花环绕。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4004,
    page_name: '弥楼衍大厅',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——弥楼衍的平静一角。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4006,
    page_name: '桥畔一隅',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——画卷中的新泰镇迎来了新的客人。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4008,
    page_name: '修正者的饭桌',
    page_desc:
      '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——无论接下来要做什么，首先要做的事情只有一件：填饱肚子。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
  {
    page_id: 4009,
    page_name: '共度良宵',
    page_desc: '记录下某处景色的贴纸背景，可以在贴纸页面中查看展示。\n——纵饮屠苏迎岁新，醉鞭策马跃青云。',
    foreground: 0,
    is_active: false,
    total_stickers: 0,
    stickers: [],
  },
]

// 画卷列表：服务端多页数据优先，单页时补齐其余默认画卷，离线时全部回退
export function resolveStickerWalls(
  profile: { sticker_walls?: StickerWall[]; sticker_wall?: StickerWall } | null,
): StickerWall[] {
  if (profile?.sticker_walls && profile.sticker_walls.length > 0) {
    return profile.sticker_walls
  }
  if (profile?.sticker_wall) {
    return [profile.sticker_wall, ...defaultStickerWalls.filter(w => w.page_id !== profile.sticker_wall?.page_id)]
  }
  return defaultStickerWalls
}

export function getStickerFlavorText(desc?: string): string {
  if (!desc) return ''
  if (desc.includes('——')) {
    const parts = desc.split('——')
    return (parts[parts.length - 1] ?? '').trim()
  }
  return desc.replace(/^记录了.*?展示。?\s*/, '').trim() || desc
}

export function stickerLayout(sticker: StickerItem) {
  const meta = stickerMetaById[String(sticker.id)]
  const leftPct = (sticker.location_x / 100).toFixed(2)
  const bottomPct = (sticker.location_y / 100).toFixed(2)
  const scaleMultiplier = (sticker.scale || 5000) / 5000
  const baseWidthPct = meta?.width_pct || 20
  const rotateDeg = ((sticker.rotate || 0) / 10000) * 360
  return {
    leftPct,
    bottomPct,
    widthPct: (baseWidthPct * scaleMultiplier).toFixed(2),
    rotateDeg,
    layer: sticker.layer,
    scaleMultiplier,
  }
}

export function wallViewport(wall: StickerWall): { width: number; height: number } {
  const meta = backgroundMetaById[String(wall.page_id)]
  const width = Number(meta?.width) || 2048
  const height = Number(meta?.height) || 1170
  return { width, height }
}

export function findStickerById(stickers: StickerItem[], id: number | null): StickerItem | null {
  if (id == null) return null
  return stickers.find(s => s.id === id) || null
}
