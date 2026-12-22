/**
 * Canvas 主题系统
 *
 * 一个主题 = 一个 Theme 对象，自己负责把整个 HUD 画到 canvas 上。
 * 同一份 drawHud 代码同时用于：屏幕实时预览 + 视频导出（保证所见即所得）
 *
 * 每周新增主题 = 加一个新的 Theme 对象，零其它代码改动。
 */
import type { Sample, VboMeta, LapInfo } from '../types'
import type { StartLightsCue } from './startLights'

/** 一帧的渲染上下文（主题画 HUD 时拿到的数据） */
export interface HudFrame {
  /** 画布尺寸（CSS 像素），主题用这个做布局 */
  width: number
  height: number

  /** 当前 playhead 时刻对应的采样（已插值，60fps 平滑） */
  current: Sample | null
  /** 全量采样（主题画轨迹/速度曲线时用） */
  samples: Sample[]
  /** 数据元信息 */
  meta: VboMeta
  /** 当前 playhead 绝对时间 ms */
  playheadT: number

  /** 派生的圈数据（DLAP 自带 / GoPro 自动分圈） */
  laps: LapInfo[]
  bestLap: LapInfo | null
  currentLap: LapInfo | null

  /** 自动分圈终点线（GoPro 等无圈号数据源有；DLAP 没有） */
  finishLine?: { a: { lat: number; lng: number }; b: { lat: number; lng: number } }

  /** 用户偏好（单位等） */
  unit?: 'kph' | 'mph'
  startLights?: StartLightsCue
}

/** 主题预览色块（缩略图用） */
export interface ThemePreview {
  bg: string
  border: string
  text: string
  accent: string
}

/**
 * 主题接口：每个主题实现 drawHud。
 * 函数职责：把整个 HUD 画到 ctx 上（不要 clearRect，那是外层负责的）。
 */
export interface Theme {
  id: string
  name: string
  preview: ThemePreview
  /** 供依赖赛道数据的主题按需准备地图。缩略图只绘制 GPS 轨迹。 */
  prepare?(samples: Sample[]): Promise<void>
  /** 主题在画布上画 HUD 的所有元素（widget、装饰等） */
  drawHud(ctx: CanvasRenderingContext2D, frame: HudFrame): void
}
