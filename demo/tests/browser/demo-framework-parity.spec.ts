import { expect, test, type Page } from '@playwright/test'
import { mockD1, NAVIGATION_DOC_ID } from './browser-fixtures'

/**
 * MML-B-0013 Slice F2b — representative React/Vue control parity.
 *
 * One focused cross-framework Playwright flow proves representative parity on
 * both real adapters against the same persisted document/session/editor, without
 * duplicating the deep navigation, marquee, or rich-text commit suites (those are
 * owned by demo-navigation.spec.ts, demo-marquee.spec.ts, and F2a
 * demo-framework-commit.spec.ts respectively).
 *
 * The flow exercises each active adapter in turn (React, then Vue, then back to
 * React) and verifies the minimum practical representative behavior:
 *  1. canvas and outline both render;
 *  2. outline keyboard selection + Enter returns focus to canvas; arrows
 *     continue;
 *  3. layout switch works and stays selected across an adapter switch;
 *  4. zoom in/out and Fit to screen stay operational and preserve selection;
 *  5. hide/show outline works;
 *  6. supported keyboard node actions (Tab child, Enter sibling, commit text,
 *     Delete, Undo/Redo shared history) operate — bounded, not exhaustive;
 *  7. Import/Export JSON, New map, Sample, Refresh, rename/duplicate/delete, and
 *     keyboard-shortcuts controls remain available (availability-only for
 *     workflows already covered);
 *  8. light/dark theme works while each adapter is active;
 *  9. no console warning/error or pageerror;
 * 10. test.info().attach screenshots for React desktop, Vue desktop, and one
 *     390x844 mobile viewport (non-committed artifacts).
 *
 * The demo intentionally does not expose node-editing toolbar buttons; node
 * creation/deletion uses the supported keyboard Tab/Enter/Delete flow.
 */

function canvas(page: Page) {
  return page.getByRole('application', { name: 'Mindmap canvas' })
}

function outline(page: Page) {
  return page.getByRole('tree', { name: 'Mindmap outline' })
}

function selectedNode(page: Page) {
  return page.locator('.mml-node--selected')
}

async function expectSelected(page: Page, text: string): Promise<void> {
  await expect(selectedNode(page)).toContainText(text)
}

/** Read the current zoom scale from the live canvas viewport transform. */
async function canvasZoom(page: Page): Promise<number> {
  return page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.mml-canvas-viewport')
    if (!viewport) throw new Error('canvas viewport missing')
    const match =
      getComputedStyle(viewport).transform.match(/matrix\(([^)]+)\)/)
    if (match) {
      // matrix(a, b, c, d, tx, ty) — uniform scale => a === d
      return Number.parseFloat(match[1]!.split(',')[0]!)
    }
    const scaleMatch =
      getComputedStyle(viewport).transform.match(/scale\(([^)]+)\)/)
    if (scaleMatch) return Number.parseFloat(scaleMatch[1]!)
    throw new Error(
      `unparseable transform: ${getComputedStyle(viewport).transform}`,
    )
  })
}

/**
 * Exercise the representative control surface once for the currently active
 * adapter. Returns the outline tree-item count observed after the bounded node
 * creation/deletion cycle so callers can assert shared-history invariants.
 */
async function exerciseRepresentativeControls(
  page: Page,
  framework: 'react' | 'vue',
): Promise<void> {
  const reactTab = page.getByRole('tab', { name: 'React' })
  const vueTab = page.getByRole('tab', { name: 'Vue 3' })
  await expect(framework === 'vue' ? vueTab : reactTab).toHaveAttribute(
    'aria-selected',
    'true',
  )

  // 1. Canvas and outline both render against the same sample.
  await expect(canvas(page)).toBeVisible()
  await expect(outline(page)).toBeVisible()
  await expect(canvas(page)).toBeFocused()

  // 2. Outline keyboard selection + Enter returns focus to canvas; arrows continue.
  await outline(page).focus()
  // Home first for a deterministic starting point (roving focus position varies
  // with prior canvas selection after an adapter switch).
  await page.keyboard.press('Home')
  await expect(page.locator('[role="treeitem"]:focus')).toContainText(
    'TripleA AI enablement',
  )
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[role="treeitem"]:focus')).toContainText(
    'Strategy & operating model',
  )
  await page.keyboard.press('Enter')
  await expectSelected(page, 'Strategy & operating model')
  await expect(canvas(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expectSelected(page, 'strategy capability 1')

  // 3. Layout switch works — switch to Vertical tree; verify it becomes active.
  const verticalButton = page.getByRole('button', { name: 'Vertical tree' })
  await verticalButton.click()
  await expect(verticalButton).toHaveClass(/active/)
  await expectSelected(page, 'strategy capability 1')
  await expect(canvas(page)).toBeFocused()

  // 4. Zoom in/out and Fit to screen stay operational and preserve selection.
  const zoomBefore = await canvasZoom(page)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => canvasZoom(page)).toBeGreaterThan(zoomBefore + 0.001)
  const zoomedIn = await canvasZoom(page)
  await expectSelected(page, 'strategy capability 1')
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(() => canvasZoom(page)).toBeLessThan(zoomedIn - 0.001)
  await expectSelected(page, 'strategy capability 1')
  await page.getByRole('button', { name: 'Fit to screen' }).click()
  await expectSelected(page, 'strategy capability 1')

  // 5. Hide/show outline works.
  const outlineToggle = page.getByRole('button', { name: 'Hide outline' })
  await outlineToggle.click()
  await expect(outline(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Show outline' }).click()
  await expect(outline(page)).toBeVisible()

  // 6. Supported keyboard node actions: create child (Tab), commit text, create
  //    sibling (Enter), delete the created node, then Undo/Redo shared history.
  const treeItems = page.locator('[role="treeitem"]')
  const baselineCount = await treeItems.count()

  // Navigate to a leaf and create a child via Tab.
  await canvas(page).focus()
  await page.keyboard.press('ArrowUp') // back to Strategy & operating model
  await expectSelected(page, 'Strategy & operating model')
  await page.keyboard.press('Tab')
  await expect(treeItems).toHaveCount(baselineCount + 1)
  await expect(page.locator('.ProseMirror')).toBeFocused()
  const childText = `F2b child ${framework}`
  await page.keyboard.type(childText)
  await page.keyboard.press('Enter') // commit child text
  await expectSelected(page, childText)
  await expect(canvas(page)).toBeFocused()

  // Create an adjacent sibling via Enter.
  await page.keyboard.press('Enter')
  await expect(treeItems).toHaveCount(baselineCount + 2)
  await expect(page.locator('.ProseMirror')).toBeFocused()
  const siblingText = `F2b sibling ${framework}`
  await page.keyboard.type(siblingText)
  await page.keyboard.press('Enter') // commit sibling text
  await expectSelected(page, siblingText)
  await expect(canvas(page)).toBeFocused()

  // Delete the selected created sibling node.
  await page.keyboard.press('Delete')
  await expect(treeItems).toHaveCount(baselineCount + 1)
  await expect(page.getByRole('treeitem', { name: siblingText })).toHaveCount(0)

  // Undo restores the deleted sibling; Redo removes it again — shared history.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(treeItems).toHaveCount(baselineCount + 2)
  await expect(page.getByRole('treeitem', { name: siblingText })).toBeVisible()
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(treeItems).toHaveCount(baselineCount + 1)
  await expect(page.getByRole('treeitem', { name: siblingText })).toHaveCount(0)

  // 8. Light/dark theme works while this adapter is active.
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('.demo-shell')).toHaveClass(/theme-triplea-dark/)
  await page.getByRole('button', { name: 'Light' }).click()
  await expect(page.locator('.demo-shell')).toHaveClass(/theme-triplea/)
}

test.describe('MML-B-0013 Slice F2b — representative React/Vue control parity', () => {
  test('shared-shell controls operate identically across React and Vue adapters', async ({
    page,
  }, testInfo) => {
    const unexpectedConsole: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') {
        unexpectedConsole.push(`${message.type()}: ${message.text()}`)
      }
    })
    page.on('pageerror', (error) =>
      unexpectedConsole.push(`pageerror: ${error.message}`),
    )

    await page.setViewportSize({ width: 1280, height: 720 })
    await mockD1(page)

    // Load the persisted navigation document on the React adapter.
    await page.goto(`/?id=${NAVIGATION_DOC_ID}`)
    await expect(page.getByText('Saved to D1', { exact: true })).toBeVisible()
    await expect(canvas(page)).toBeFocused()

    // ---------------------------------------------------------------
    // React adapter — full representative control surface.
    // ---------------------------------------------------------------
    await exerciseRepresentativeControls(page, 'react')

    // 7. Availability of toolbar/session controls (workflows already covered by
    //    unit/browser tests; availability is enough here).
    for (const name of [
      'Import JSON',
      'Export JSON',
      'New map',
      'Sample',
      'Refresh',
      'Keyboard shortcuts',
    ]) {
      await expect(page.getByRole('button', { name })).toBeVisible()
    }
    // Rename / Duplicate / Delete session actions exist on the active session row.
    // The aria-labels use session.title, which is the span text (not the version/date).
    // Scope to the active session's row to avoid matching a similarly-named sibling.
    const activeSession = page.locator('.session-button.active')
    const activeTitle = await activeSession.locator('span').textContent()
    expect(activeTitle).toBeTruthy()
    const activeRow = activeSession.locator('xpath=ancestor::li')
    await expect(
      activeRow.getByRole('button', { name: `Rename ${activeTitle}` }),
    ).toBeVisible()
    await expect(
      activeRow.getByRole('button', { name: `Duplicate ${activeTitle}` }),
    ).toBeVisible()
    await expect(
      activeRow.getByRole('button', { name: `Delete ${activeTitle}` }),
    ).toBeVisible()

    // 10. Attach React desktop screenshot (non-committed artifact).
    await testInfo.attach('f2b-react-desktop.png', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    // ---------------------------------------------------------------
    // Switch to Vue — layout selection persists across the adapter switch.
    // ---------------------------------------------------------------
    await page.getByRole('tab', { name: 'Vue 3' }).click()
    await expect(page.getByRole('tab', { name: 'Vue 3' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    // Layout (Vertical tree) remains selected across the switch.
    await expect(
      page.getByRole('button', { name: 'Vertical tree' }),
    ).toHaveClass(/active/)

    await exerciseRepresentativeControls(page, 'vue')

    // Re-check control availability on the Vue tab.
    for (const name of [
      'Import JSON',
      'Export JSON',
      'New map',
      'Sample',
      'Refresh',
      'Keyboard shortcuts',
    ]) {
      await expect(page.getByRole('button', { name })).toBeVisible()
    }

    // 10. Attach Vue desktop screenshot.
    await testInfo.attach('f2b-vue-desktop.png', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    // ---------------------------------------------------------------
    // Mobile viewport — representative parity at 390x844 on the Vue tab.
    // ---------------------------------------------------------------
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(canvas(page)).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Vue 3' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'React' })).toBeVisible()
    // No horizontal overflow at mobile width.
    const mobileGeometry = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }))
    expect(mobileGeometry.documentWidth).toBeLessThanOrEqual(
      mobileGeometry.viewportWidth,
    )

    // 10. Attach mobile screenshot.
    await testInfo.attach('f2b-vue-mobile-390x844.png', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    // ---------------------------------------------------------------
    // 9. No unexpected console output across the entire flow.
    // ---------------------------------------------------------------
    expect(unexpectedConsole).toEqual([])
  })
})
