'use client'

import { useEffect, useState } from 'react'
import styles from './upload-motion.module.css'

type Phase = 'idle' | 'drag' | 'busy' | 'ready' | 'success'

function ImportedRows({ rows }: { rows: number }) {
  const [count, setCount] = useState(rows)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / 750))
      setCount(Math.round(rows * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [rows])
  return <>{count.toLocaleString()} rows</>
}

export function UploadMotion({ phase, detail, rows, spreadsheet = false }: {
  phase: Phase
  rows?: number
  detail?: string
  spreadsheet?: boolean
}) {
  return (
    <span className={styles.scene} data-phase={phase} aria-hidden="true">
      <span className={styles.back} />
      <span className={styles.paper} />
      <span className={styles.paper} />
      <span className={styles.paper}><span>{spreadsheet ? 'X' : '↑'}</span></span>
      <span className={styles.front}><span>{rows === undefined ? detail : <ImportedRows rows={rows} />}</span></span>
    </span>
  )
}
