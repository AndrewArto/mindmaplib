import { expect, test, type Page } from '@playwright/test'
import {
  type MockD1Controller,
  mockD1,
  NAVIGATION_DOC_ID,
} from './browser-fixtures'

/**
 * MML-B-0013 Slice F2a — cross-framework rich-text commit, shared history,
 * and exact D1 autosave counts.
 *
 * This spec proves the shared-shell invariants using real React and Vue
 * adapters against one persisted navigation document:
 *  - a no-edit React -> Vue -> React switch creates zero PUTs and preserves
 *    session id, selected node, and URL id;
 *  - an active rich-text edit during React -> Vue commits exactly once on
 *    the old adapter unmount, and the reverse Vue -> React path commits
 *    exactly once more;
 *  - shared undo/redo history survives adapter switches, each document
 *    transaction follows the normal single-save path, and framework switches
 *    add no save;
 *  - no console.warn, console.error, or pageerror occurs.
 *
 * Put counts are the authoritative save evidence: the shell subscription
 * coalesces every document transaction (content + any layout/measure side
 * effect) within one debounce window into exactly one D1 PUT. Version deltas
 * are intentionally NOT asserted — they depend on core layout internals and
 * undo/redo always bumps the live revision upward, so content + PUT count are
 * the stable invariants.
 */

const AUTOSAVE_DEBOUNCE_MS = 2000

function canvas(page: Page) {
  return page.getByRole('application', { name: 'Mindmap canvas' })
}

function selectedNode(page: Page) {
  return page.locator('.mml-node--selected')
}

function activeSessionButton(page: Page) {
  return page.locator('.session-button.active')
}

async function expectSelected(page: Page, text: string): Promise<void> {
  await expect(selectedNode(page)).toContainText(text)
}

/** Wait until the controller records `expected` successful PUTs. */
async function waitForPutCount(
  controller: MockD1Controller,
  expected: number,
): Promise<void> {
  await expect
    .poll(() => controller.successfulPutCount(), { timeout: 10_000 })
    .toBe(expected)
}

/** Assert the status badge has settled to the saved label. */
async function expectSavedBadge(page: Page): Promise<void> {
  await expect(page.getByText('Saved to D1', { exact: true })).toBeVisible()
}

/** Read the selected node's data-node-id from the canvas. */
async function selectedNodeId(page: Page): Promise<string | null> {
  return selectedNode(page).getAttribute('data-node-id')
}

/** Read the text stored in D1 for a node, or null if missing. */
function storedNodeText(
  controller: MockD1Controller,
  docId: string,
  nodeId: string,
): string | null {
  const doc = controller.getStoredDoc(docId)
  const node = doc?.nodes[nodeId]
  return node?.content.content[0]?.content[0]?.text ?? null
}

async function startEditing(page: Page): Promise<void> {
  await page.keyboard.press('F2')
  await expect(page.locator('.mml-node-content--editing')).toBeVisible()
  await expect(page.locator('.ProseMirror')).toBeFocused()
}

test.describe('MML-B-0013 Slice F2a — cross-framework commit and shared history', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
  })

  test('no-edit switch saves nothing; active edits commit once each direction; undo/redo is shared', async ({
    page,
  }) => {
    const unexpectedConsole: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') {
        unexpectedConsole.push(`${message.type()}: ${message.text()}`)
      }
    })
    page.on('pageerror', (error) =>
      unexpectedConsole.push(`pageerror: ${error.message}`),
    )

    const controller = await mockD1(page)

    // Load the persisted navigation document on the React adapter.
    await page.goto(`/?id=${NAVIGATION_DOC_ID}`)
    await expectSavedBadge(page)
    await expect(canvas(page)).toBeFocused()

    // No PUT should have fired merely from loading the existing session.
    expect(controller.successfulPutCount()).toBe(0)

    // Select the "Strategy & operating model" branch node via keyboard.
    await page.keyboard.press('ArrowDown')
    await expectSelected(page, 'Strategy & operating model')
    const strategyNodeId = await selectedNodeId(page)
    expect(strategyNodeId).toBeTruthy()

    // --------------------------------------------------------------------
    // 1. No-edit React -> Vue -> React switch creates zero PUTs and preserves
    //    session id, selected node text, and URL id.
    // --------------------------------------------------------------------
    const vueTab = page.getByRole('tab', { name: 'Vue 3' })
    const reactTab = page.getByRole('tab', { name: 'React' })

    await vueTab.click()
    await expect(vueTab).toHaveAttribute('aria-selected', 'true')
    await expectSelected(page, 'Strategy & operating model')

    await reactTab.click()
    await expect(reactTab).toHaveAttribute('aria-selected', 'true')
    await expectSelected(page, 'Strategy & operating model')

    // Settle the debounce window: a no-edit switch must not schedule a save.
    await page.waitForTimeout(AUTOSAVE_DEBOUNCE_MS + 500)
    expect(controller.successfulPutCount()).toBe(0)
    // Session id and URL id survive the switch.
    expect(new URL(page.url()).searchParams.get('id')).toBe(NAVIGATION_DOC_ID)
    await expect(activeSessionButton(page)).toBeVisible()

    // --------------------------------------------------------------------
    // 2. Active React rich-text edit -> switch to Vue commits exactly once.
    //    Editing ends, Vue shows the text on the same selected node/session,
    //    stored D1 document has the text, exactly one successful PUT.
    // --------------------------------------------------------------------
    const REACT_SUFFIX = ' [committed-on-react-switch]'
    await startEditing(page)
    await page.keyboard.type(REACT_SUFFIX)
    // Do NOT press Enter — switch framework while editing is active.
    await vueTab.click()
    await expect(vueTab).toHaveAttribute('aria-selected', 'true')
    // Editing ended on the new adapter.
    await expect(page.locator('.mml-node-content--editing')).toHaveCount(0)
    await expectSelected(page, `Strategy & operating model${REACT_SUFFIX}`)
    // Same selected node id and session survived.
    expect(await selectedNodeId(page)).toBe(strategyNodeId)
    expect(new URL(page.url()).searchParams.get('id')).toBe(NAVIGATION_DOC_ID)

    // Exactly one successful PUT for the committed edit.
    await waitForPutCount(controller, 1)
    await expectSavedBadge(page)
    expect(storedNodeText(controller, NAVIGATION_DOC_ID, strategyNodeId!)).toBe(
      `Strategy & operating model${REACT_SUFFIX}`,
    )

    // --------------------------------------------------------------------
    // 3. Active Vue rich-text edit -> switch to React commits exactly once
    //    more. Reverse path identical; total PUT count increases by exactly one.
    // --------------------------------------------------------------------
    const VUE_SUFFIX = ' [committed-on-vue-switch]'
    await startEditing(page)
    await page.keyboard.type(VUE_SUFFIX)
    // Do NOT press Enter — switch back to React while editing is active.
    await reactTab.click()
    await expect(reactTab).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.mml-node-content--editing')).toHaveCount(0)
    await expectSelected(
      page,
      `Strategy & operating model${REACT_SUFFIX}${VUE_SUFFIX}`,
    )
    expect(await selectedNodeId(page)).toBe(strategyNodeId)

    await waitForPutCount(controller, 2)
    await expectSavedBadge(page)
    expect(storedNodeText(controller, NAVIGATION_DOC_ID, strategyNodeId!)).toBe(
      `Strategy & operating model${REACT_SUFFIX}${VUE_SUFFIX}`,
    )

    // --------------------------------------------------------------------
    // 4. Shared undo/redo history survives adapter switches.
    //    Undo removes only the last Vue edit; redo restores it. Each document
    //    transaction follows the normal single-save path; framework switches
    //    add no save.
    // --------------------------------------------------------------------
    // Undo: reverts the Vue edit (the last committed transaction).
    await page.getByRole('button', { name: 'Undo' }).click()
    await expectSelected(page, `Strategy & operating model${REACT_SUFFIX}`)
    expect(await selectedNodeId(page)).toBe(strategyNodeId)

    await waitForPutCount(controller, 3)
    await expectSavedBadge(page)
    expect(storedNodeText(controller, NAVIGATION_DOC_ID, strategyNodeId!)).toBe(
      `Strategy & operating model${REACT_SUFFIX}`,
    )

    // Redo: restores the Vue edit.
    await page.getByRole('button', { name: 'Redo' }).click()
    await expectSelected(
      page,
      `Strategy & operating model${REACT_SUFFIX}${VUE_SUFFIX}`,
    )
    expect(await selectedNodeId(page)).toBe(strategyNodeId)

    await waitForPutCount(controller, 4)
    await expectSavedBadge(page)
    expect(storedNodeText(controller, NAVIGATION_DOC_ID, strategyNodeId!)).toBe(
      `Strategy & operating model${REACT_SUFFIX}${VUE_SUFFIX}`,
    )

    // No unexpected console output across the entire flow.
    expect(unexpectedConsole).toEqual([])
  })
})
