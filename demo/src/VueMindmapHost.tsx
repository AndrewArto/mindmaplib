// React-to-Vue bridge: mounts the @mindmaplib/vue Mindmap component into a
// React-owned DOM element. One Vue app while active, reactive prop updates,
// idempotent unmount under StrictMode.

import { useEffect, useRef } from 'react'
import { createApp, h, reactive, type App as VueApp } from 'vue'
import { Mindmap } from '@mindmaplib/vue'
import type { LayoutMode, MindmapEditor } from '@mindmaplib/core'

/** Default CSS class applied to the Vue Mindmap container. */
const DEFAULT_CLASS_NAME = 'demo-mindmap'

export interface VueMindmapHostProps {
  editor: MindmapEditor
  showOutline: boolean
  layoutMode: LayoutMode
  outlineWidth: number
  className?: string
}

/**
 * Reactive scalar props that flow into the Vue Mindmap component. Only these
 * are tracked for updates; the editor is passed as a stable reference and the
 * Vue component subscribes to it internally.
 */
interface ReactiveProps {
  showOutline: boolean
  layoutMode: LayoutMode | undefined
  outlineWidth: number
  className: string
}

export function VueMindmapHost({
  editor,
  showOutline,
  layoutMode,
  outlineWidth,
  className = DEFAULT_CLASS_NAME,
}: VueMindmapHostProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const vueAppRef = useRef<VueApp | null>(null)
  const reactivePropsRef = useRef<ReactiveProps | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const reactiveProps = reactive<ReactiveProps>({
      showOutline,
      layoutMode,
      outlineWidth,
      className,
    })
    reactivePropsRef.current = reactiveProps

    const RootComponent = {
      render() {
        // Honor the public Vue Mindmap props: className is the documented
        // container-class prop; showOutline/layoutMode/outlineWidth are the
        // reactive display props. gridType and showGrid keep the Mindmap
        // defaults (dots / on) and so are not forwarded.
        return h(Mindmap, {
          editor,
          showOutline: reactiveProps.showOutline,
          layoutMode: reactiveProps.layoutMode,
          outlineWidth: reactiveProps.outlineWidth,
          className: reactiveProps.className,
        })
      },
    }

    const app = createApp(RootComponent)
    app.mount(container)
    vueAppRef.current = app

    return () => {
      app.unmount()
      vueAppRef.current = null
      reactivePropsRef.current = null
    }
    // Re-mount only when the editor identity changes; prop updates are pushed
    // into the reactive object in the effect below, without a full remount.
  }, [editor])

  // Push prop updates into the existing reactive object so the Vue Mindmap
  // re-renders without remounting the Vue app (React-pure: effect, not render).
  useEffect(() => {
    const reactiveProps = reactivePropsRef.current
    if (reactiveProps) {
      reactiveProps.showOutline = showOutline
      reactiveProps.layoutMode = layoutMode
      reactiveProps.outlineWidth = outlineWidth
      reactiveProps.className = className
    }
  }, [showOutline, layoutMode, outlineWidth, className])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
