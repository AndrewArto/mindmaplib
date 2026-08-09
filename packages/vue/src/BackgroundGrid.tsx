// BackgroundGrid: dot or line grid background for the canvas.
//
// Rendered as a styled div inside the transformed viewport container,
// so the grid pans/zooms with the content for spatial context.

import { defineComponent } from 'vue'

const DOT_SPACING = 24
const LINE_SPACING = 24

export const BackgroundGrid = defineComponent({
  name: 'MmlBackgroundGrid',
  props: {
    type: {
      type: String as () => 'dots' | 'lines' | 'none',
      required: true,
    },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  setup(props) {
    return () => {
      if (props.type === 'none') return null

      if (props.type === 'dots') {
        return (
          <div
            class="mml-background-grid mml-background-grid--dots"
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: `${props.width}px`,
              height: `${props.height}px`,
              backgroundImage: `radial-gradient(circle, var(--mml-grid-color, #ccc) 1px, transparent 1px)`,
              backgroundSize: `${DOT_SPACING}px ${DOT_SPACING}px`,
              pointerEvents: 'none',
            }}
          />
        )
      }

      // lines
      return (
        <div
          class="mml-background-grid mml-background-grid--lines"
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${props.width}px`,
            height: `${props.height}px`,
            backgroundImage: `
              linear-gradient(to right, var(--mml-grid-color, #ddd) 1px, transparent 1px),
              linear-gradient(to bottom, var(--mml-grid-color, #ddd) 1px, transparent 1px)
            `,
            backgroundSize: `${LINE_SPACING}px ${LINE_SPACING}px`,
            pointerEvents: 'none',
          }}
        />
      )
    }
  },
})
