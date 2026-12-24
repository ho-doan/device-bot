import { expect, test, type Page } from '@playwright/test'
import {
  demoEmail,
  demoPassword,
  enterField,
  loginHeading,
  workspaceHeading,
} from './orbit-test-helpers.js'

const invalidEmail = 'Enter a valid email address.'
const rejected = 'Email or password is incorrect. Try the demo account below.'
const validation = 'Check the highlighted fields to continue.'
const resetHeading = 'Forgot your password?'

const screen = (page: Page) => page.getByTestId('orbit-viewport')
const emailField = (page: Page) => page.getByTestId('email-field').locator('input')
const passwordField = (page: Page) => page.getByTestId('password-field').locator('input')
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.goto('/#/login')
  await expect(heading(page, loginHeading)).toBeVisible()
})

test('IT-02 validates empty and invalid fields, then accepts the corrected email', async ({ page }) => {
  const submit = page.getByTestId('sign-in-button')
  await submit.click()
  await expect(screen(page).getByText(invalidEmail)).toBeVisible()
  await expect(screen(page).getByText('Enter your password.')).toBeVisible()
  await expect(page.getByRole('alert', { name: validation })).toBeVisible()

  await enterField(emailField(page), 'not-an-email')
  await enterField(passwordField(page), demoPassword)
  await submit.click()
  await expect(screen(page).getByText(invalidEmail)).toBeVisible()
  await expect(screen(page).getByText('Enter your password.')).toBeHidden()

  await enterField(emailField(page), demoEmail)
  await submit.click()
  await expect(heading(page, workspaceHeading)).toBeVisible()
})

test('IT-03 Tab advances focus, password visibility preserves value, Enter submits', async ({ page }) => {
  const field = passwordField(page)
  await enterField(emailField(page), demoEmail)
  await page.keyboard.press('Tab')
  await expect(field).toBeFocused()
  await page.keyboard.insertText(demoPassword)
  for (let index = 0; index < 2; index++) {
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(field).toHaveAttribute('type', 'text')
    await expect(field).toHaveValue(demoPassword)
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(field).toHaveAttribute('type', 'password')
  }
  await emailField(page).focus()
  await page.keyboard.press('Tab')
  await expect(field).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, workspaceHeading)).toBeVisible()
})

test('IT-04 locks the form during sign-in, preserves input on failure, and allows retry', async ({ page }) => {
  const user = emailField(page)
  const secret = passwordField(page)
  const submit = page.getByTestId('sign-in-button')
  await enterField(user, demoEmail)
  await enterField(secret, 'incorrect')
  await submit.click()
  await expect(submit).toBeDisabled()
  await expect(user).toBeDisabled()
  await expect(secret).toBeDisabled()
  await expect(page.getByRole('alert', { name: rejected })).toBeVisible()
  await expect(user).toHaveValue(demoEmail)
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(secret).toHaveValue('incorrect')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await enterField(secret, demoPassword)
  await submit.click()
  await expect(heading(page, workspaceHeading)).toBeVisible()
})

test('IT-05 normalizes email and preserves password case and spaces', async ({ page }) => {
  const submit = page.getByTestId('sign-in-button')
  await enterField(emailField(page), demoEmail)
  for (const wrong of ['orbit123!', ' Orbit123! ', 'Orbit123! ']) {
    await enterField(passwordField(page), wrong)
    await submit.click()
    await expect(submit).toBeDisabled()
    await expect(page.getByRole('alert', { name: rejected })).toBeVisible()
  }
  await enterField(emailField(page), '  ALEX@ORBIT.DEMO  ')
  await enterField(passwordField(page), demoPassword)
  await submit.click()
  await expect(heading(page, workspaceHeading)).toBeVisible()
})

test('IT-06 validates reset, submits with Enter, and accepts the original password', async ({ page }) => {
  await page.getByTestId('forgot-password-button').click()
  await expect(heading(page, resetHeading)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show password' })).toBeHidden()
  await expect(screen(page).getByRole('textbox')).toHaveCount(1)
  await page.getByTestId('password-reset-button').click()
  await expect(screen(page).getByText(invalidEmail)).toBeVisible()
  const user = emailField(page)
  await enterField(user, 'someone@example.org')
  await page.keyboard.press('Enter')
  await expect(user).toBeDisabled()
  await expect(page.getByTestId('back-to-sign-in-button')).toBeDisabled()
  await expect(heading(page, 'You’re all set.')).toBeVisible()
  await expect(screen(page).getByText('Reset request simulated. This demo does not send email or change your password.')).toBeVisible()
  await page.getByTestId('back-to-sign-in-button').click()
  await expect(heading(page, loginHeading)).toBeVisible()
  await enterField(user, demoEmail)
  await enterField(passwordField(page), demoPassword)
  await page.getByTestId('sign-in-button').click()
  await expect(heading(page, workspaceHeading)).toBeVisible()
})
