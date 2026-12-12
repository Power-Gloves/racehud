import { useRef, useState } from 'react'

/** 偏移只属于当前素材配对。保留 GPS 换片也必须撤销旧对齐结果。 */
export function usePairing() {
  const [videoOffsetMs, setVideoOffsetMs] = useState(0)
  const [dataOffsetMs, setDataOffsetMs] = useState(0)
  const [playheadT, setPlayheadT] = useState(0)
  const [locked, setLocked] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)
  const syncGeneration = useRef(0)
  const syncAbortRef = useRef<AbortController | null>(null)
  function resetPair(origin: number) {
    syncGeneration.current++
    syncAbortRef.current?.abort()
    syncAbortRef.current = null
    setSyncing(false)
    setSyncMsg(null)
    setLocked(true)
    setDataOffsetMs(origin)
    setVideoOffsetMs(origin)
    setPlayheadT(origin)
  }
  return { videoOffsetMs, setVideoOffsetMs, dataOffsetMs, setDataOffsetMs, playheadT, setPlayheadT,
    locked, setLocked, syncing, setSyncing, syncMsg, setSyncMsg, syncGeneration, syncAbortRef, resetPair }
}
