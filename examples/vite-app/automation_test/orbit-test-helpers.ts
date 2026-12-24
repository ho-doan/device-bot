import { expect, type Locator, type Page } from '@playwright/test'

export const demoEmail = 'alex@orbit.demo'
export const demoPassword = 'Orbit123!'
export const workspaceHeading = 'A fresh start, Alex.'
export const loginHeading = 'Welcome back.'

export async function expectFlutterRoute(page: Page, path: string, from: string | null = null) {
  await expect(page).toHaveURL((url) => {
    const route = new URL(url.hash.slice(1), url.origin)
    return route.pathname === path && route.searchParams.get('from') === from
  })
}

export async function enterField(field: Locator, value: string) {
  // The semantics input can be replaced while its Flutter editor gets focus.
  // Reacquire it and repeat only the idempotent replacement.
  await expect(async () => {
    await field.focus({ timeout: 1000 })
    await expect(field).toBeFocused({ timeout: 1000 })
    await field.fill(value, { timeout: 1000 })
    await expect(field).toHaveValue(value, { timeout: 1000 })
  }).toPass({ timeout: 6000 })
}

export async function openDemoWorkspace(page: Page) {
  await page.getByRole('button', { name: 'Try demo workspace' }).click()
}
