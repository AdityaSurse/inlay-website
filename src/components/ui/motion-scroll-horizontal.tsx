"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react"

export interface ScrollHorizontalProps {
  children: ReactNode
  className?: string
  label: string
}

/**
 * Pinned gallery that travels sideways while the page scrolls down.
 * On phones and with reduced motion it becomes a native swipeable row.
 */
export function ScrollHorizontal({ children, className = "", label }: ScrollHorizontalProps) {
  const targetRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [distance, setDistance] = useState(0)
  const [wide, setWide] = useState(false)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start start", "end end"] })
  const x = useTransform(scrollYProgress, [0, 1], [0, -distance])
  const pinned = wide && !reduce

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const mq = window.matchMedia("(min-width: 900px)")
    const measure = () => {
      setWide(mq.matches)
      setDistance(Math.max(0, track.scrollWidth - document.documentElement.clientWidth))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={targetRef} className={className} style={{ height: pinned ? `calc(100svh + ${distance}px)` : undefined }}>
      <div className={pinned ? "sticky top-0 flex h-svh items-center overflow-hidden" : "swipe-row overflow-x-auto"} role="region" aria-label={label} tabIndex={pinned ? undefined : 0}>
        <motion.div ref={trackRef} className="flex w-max" style={{ x: pinned ? x : 0 }}>
          {children}
        </motion.div>
      </div>
    </div>
  )
}

export default ScrollHorizontal
