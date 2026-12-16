import { useEffect, useState } from 'react'
import { nowSec } from './format'

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(nowSec)
  useEffect(() => {
    const id = setInterval(() => setNow(nowSec()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
