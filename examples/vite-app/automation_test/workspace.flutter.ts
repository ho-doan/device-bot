import { expect, test, type Page } from '@playwright/test'
import {
  demoEmail,
  enterField,
  expectFlutterRoute,
  loginHeading,
  openDemoWorkspace,
  workspaceHeading,
} from './orbit-test-helpers.js'

async function expectAccount(page: Page) {
  await expectFlutterRoute(page, '/account')
  await expect(page.getByRole('heading', { name: 'Alex Lane' })).toBeVisible()
  await expect(page.getByText(demoEmail, { exact: true })).toBeVisible()
}

test('IT-07 reset cancellation and completion preserve the protected destination', async ({ page }) => {
  await page.goto('/#/account')
  await expectFlutterRoute(page, '/login', '/account')
  const forgot = page.getByTestId('forgot-password-button')
  const back = page.getByTestId('back-to-sign-in-button')
  await forgot.click()
  await expectFlutterRoute(page, '/forgot-password', '/account')
  await back.click()
  await expectFlutterRoute(page, '/login', '/account')
  await forgot.click()
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible()
  await enterField(page.getByTestId('email-field').locator('input'), demoEmail)
  await page.getByTestId('password-reset-button').click()
  await expect(page.getByRole('heading', { name: 'You’re all set.' })).toBeVisible()
  await back.click()
  await expectFlutterRoute(page, '/login', '/account')
  await openDemoWorkspace(page)
  await expectAccount(page)
})

test('IT-08 checklist state, progress and all three Account entry points', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.goto('/#/login')
  await openDemoWorkspace(page)
  const task = (index: number) => page.getByTestId(`task-${index}-checkbox`)
  await expect(page.getByText('1/3')).toBeVisible()
  await expect(task(1)).toBeChecked()
  await task(1).click()
  await expect(page.getByText('0/3')).toBeVisible()
  await expect(task(1)).not.toBeChecked()
  for (const index of [2, 3, 1]) {
    await task(index).click()
    await expect(task(index)).toBeChecked()
  }
  await expect(page.getByText('3/3')).toBeVisible()
  const progress = page.getByRole('progressbar', { name: /^3 of 3 tasks complete/ })
  await expect(progress).toHaveAttribute('aria-valuenow', '100')
  await expect(page.getByText('20 min')).toBeVisible()
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'Workspace' })
  await nav.getByRole('button', { name: /^Account/ }).click()
  await expectAccount(page)
  for (const entry of ['view-profile-button', 'account-avatar-button']) {
    await nav.getByRole('button', { name: /^Overview/ }).click()
    await expect(page.getByText('1/3')).toBeVisible()
    await page.getByTestId(entry).click()
    await expectAccount(page)
  }
})

test('IT-09 sign-out protects both routes and re-login returns to Account', async ({ page }) => {
  await page.goto('/#/login')
  await openDemoWorkspace(page)
  await page.getByTestId('view-profile-button').click()
  await expectAccount(page)
  const signOut = page.getByTestId('sign-out-button')
  await signOut.click()
  await expectFlutterRoute(page, '/login', '/account')
  await expect(page.getByText('Alex Lane')).toBeHidden()
  await expect(page.getByRole('heading', { name: workspaceHeading })).toBeHidden()
  await openDemoWorkspace(page)
  await expectAccount(page)
  await signOut.click()
  await expectFlutterRoute(page, '/login', '/account')
  for (const route of ['/home', '/account']) {
    await page.goto('/#' + route)
    await expectFlutterRoute(page, '/login', route)
    await expect(page.getByRole('heading', { name: loginHeading })).toBeVisible()
  }
})
