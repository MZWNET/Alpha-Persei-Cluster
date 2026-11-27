import { createSignal, onSettled } from 'solid-js'

export function useElementSize<T extends HTMLElement>() {
  const [width, setWidth] = createSignal(0)
  const [height, setHeight] = createSignal(0)
  let element: T | null = null
  let observer: ResizeObserver | null = null

  const sync = () => {
    if (!element) return
    const w = element.clientWidth
    const h = element.clientHeight
    if (w > 0 || h > 0) {
      setWidth(w)
      setHeight(h)
    }
  }

  const ref = (node: T | null) => {
    element = node
    observer?.disconnect()
    observer = null
    if (node) {
      sync()
      observer = new ResizeObserver(sync)
      observer.observe(node)
    }
  }

  onSettled(() => () => observer?.disconnect())

  return { ref, width, height }
}
