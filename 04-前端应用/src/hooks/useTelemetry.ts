import { useState } from 'react'
import type { ParsedVbo } from '../types'
import { prepareTelemetry } from '../telemetry/prepare'

type Source = {
  raw: ParsedVbo
  autoLapPos: number | null
  fileLine: boolean
  prepared: ReturnType<typeof prepareTelemetry>
}

/** 保留原始样本。起跑线、过线次数和圈数据同时更新，避免把新线和旧圈配在一起。 */
export function useTelemetry() {
  const [source, setSource] = useState<Source | null>(null)
  function loadData(raw: ParsedVbo) {
    const prepared = prepareTelemetry(raw, null)
    setSource({ raw, prepared, autoLapPos: null, fileLine: false })
    return prepared
  }
  function updateGate(autoLapPos: number | null, fileLine: boolean) {
    if (!source) return
    const prepared = prepareTelemetry(source.raw, autoLapPos, fileLine)
    setSource({ raw: source.raw, autoLapPos, fileLine, prepared })
  }
  return {
    data: source?.prepared.data ?? null,
    finishLine: source?.prepared.finishLine ?? null,
    crossings: source?.prepared.crossings ?? 0,
    autoLapPos: source?.autoLapPos ?? null,
    fileLine: source?.fileLine ?? false,
    loadData, updateGate, unloadData: () => setSource(null),
  }
}
