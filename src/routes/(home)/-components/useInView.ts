import { useEffect, useRef, useState } from 'react'

/**
 * Whether the element has come into view, for rumors-site's slide-in pictures (react-spring on scroll
 * there). `threshold` is the share of the element that must show; keep it well below 1, which an
 * element taller than the window never reaches. Put the ref on an element that stays in place: one
 * that the animation moves off the screen would never come into view. Once true it stays true,
 * so a picture never leaves while part of it still shows. Before hydration, and
 * where IntersectionObserver is missing, it reports true, so the pictures are never stuck hidden.
 */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isIntersecting = entry?.isIntersecting ?? true
        setInView(isIntersecting)
        if (isIntersecting) observer.disconnect()
      },
      { threshold },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [threshold])
  return [ref, inView] as const
}
