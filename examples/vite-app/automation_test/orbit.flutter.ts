import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/#/login')
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
})

test('IT-01 Flutter Web demo starts with one completed task', async ({ page }) => {
  await page.getByRole('button', { name: 'Try demo workspace' }).click()
  await expect(page.getByRole('heading', { name: 'A fresh start, Alex.' })).toBeVisible()
  await expect(page.getByText('1/3')).toBeVisible()
  for (const width of [800, 799]) {
    await page.setViewportSize({ width, height: 720 })
    await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(1)
    await expect(page.getByTestId('rail-sign-out-button')).toBeVisible({ visible: width >= 800 })
  }
})
