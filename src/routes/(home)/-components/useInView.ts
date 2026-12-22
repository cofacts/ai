import { useEffect, useRef, useState } from 'react'

/**
 * Whether the element is in view, for rumors-site's slide-in pictures (react-spring on scroll
 * there). `threshold` is the share of the element that must show. Before hydration, and where
 * IntersectionObserver is missing, it reports true, so the pictures are never stuck hidden.
 */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? true),
      { threshold },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [threshold])
  return [ref, inView] as const
}
