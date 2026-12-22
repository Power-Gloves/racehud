/**
 * 主题注册表
 *
 * 加新主题：
 *   1. 在 builtin/ 下加一个 .ts 文件，导出 Theme 对象
 *   2. 在这里 import 并加进 THEMES 数组
 *   完成。零其它代码改动。
 */
import { minimalTheme } from './builtin/minimal'
import { kerbTheme } from './studio/kerb'
import { formulaThemes } from './studio/formula'
import { steeringThemes } from './studio/steeringThemes'
import { studioThemes } from './studio/themes'
import { collection } from './studio/collection'
import { customTheme, customNoLapTheme } from './builtin/custom'
import type { Theme } from './types'

export const THEMES: Theme[] = [
  minimalTheme,
  kerbTheme,
  ...formulaThemes,
  ...steeringThemes,
  ...collection,
  ...studioThemes,
  customTheme,
  customNoLapTheme,
]

export const descriptions: Record<string, string> = {
    kerb: '蓝黄灯带 · 速度曲线',
    rossa: '机械黄表 · 三旋钮', papaya: '中置车速 · 双翼灯带',
    silver: '悬浮读数 · 速度曲线', charge: '右置车速 · 红黄侧翼',
    sprint: '模拟转向 · 冲刺灯带', tide: '模拟转向 · 速度曲线', touring: '模拟转向 · 机械表盘',
    minimal: '速度、圈榜与 G 值', apex: '蓝白赛事转播', chrono: '琥珀机械仪表', air: '薄荷绿无框底栏',
    endurance: '侧边计时与速度曲线', slipstream: '荧光速度刻度', heritage: '复古赛车计时牌',
    custom: '组合仪表和弯道速度', 'custom-no-lap': '组合仪表与线路',
}

export const DEFAULT_THEME_ID = 'minimal'

export function getTheme(id: string): Theme {
  const legacy: Record<string, string> = { neon: 'slipstream', f1: 'apex', jdm: 'endurance', race: 'chrono', roadbook: 'endurance', azure: 'apex', mint: 'air', coral: 'heritage' }
  return THEMES.find(t => t.id === (legacy[id] ?? id)) ?? THEMES[0]
}

export type { Theme, HudFrame, ThemePreview } from './types'
