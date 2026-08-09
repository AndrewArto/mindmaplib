// React-to-Vue bridge: mounts the @mindmaplib/vue Mindmap component into a
// React-owned DOM element. One Vue app while active, reactive prop updates,
// idempotent unmount under StrictMode.

import { useEffect, useRef } from 'react'
import { createApp, h, reactive, shallowRef, type App as VueApp } from 'vue'
import { Mindmap } from '@mindmaplib/vue'
import type { LayoutMode, MindmapEditor } from '@mindmaplib/core'

export interface VueMindmapHostProps {
  editor: MindmapEditor
  showOutline: boolean
  layoutMode: LayoutMode
  outlineWidth: number
  className?: string
}

/** Reactive scalar props that flow into the Vue Mindmap component. */
interface ReactiveProps {
  showOutline: boolean
  layoutMode: LayoutMode | undefined
  outlineWidth: number
  className: string
}

export function VueMindmapHost(props: VueMindmapHostProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const vueAppRef = useRef<VueApp | null>(null)
  const reactivePropsRef = useRef<ReactiveProps | null>(null)
  const editorRef = useRef(props.editor)

  const currentReactive = reactivePropsRef.current
  if (currentReactive) {
    currentReactive.showOutline = props.showOutline
    currentReactive.layoutMode = props.layoutMode
    currentReactive.outlineWidth = props.outlineWidth
    currentReactive.className = props.className ?? 'demo-mindmap'
  }
  editorRef.current = props.editor

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const editor = editorRef.current
    // Only the scalar display props are reactive. The editor is passed as a
    // stable reference; the Vue Mindmap component subscribes to it internally.
    const reactiveProps = reactive<ReactiveProps>({
      showOutline: props.showOutline,
      layoutMode: props.layoutMode,
      outlineWidth: props.outlineWidth,
      className: props.className ?? 'demo-mindmap',
    })
    reactivePropsRef.current = reactiveProps

    const editorRefForRender = shallowRef(editor)

    const RootComponent = {
      render() {
        return h(Mindmap as never, {
          editor: editorRefForRender.value,
          showOutline: reactiveProps.showOutline,
          layoutMode: reactiveProps.layoutMode,
          outlineWidth: reactiveProps.outlineWidth,
          gridType: 'dots',
          class: reactiveProps.className,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.editor])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
