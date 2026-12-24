import { expect, test, type Page } from '@playwright/test'

const email = 'alex@orbit.demo'
const password = 'Orbit123!'
const invalidEmail = 'Enter a valid email address.'
const rejected = 'Email or password is incorrect. Try the demo account below.'

async function demo(page: Page) {
  await page.getByRole('button', { name: 'Try demo workspace' }).click()
  await expect(page.getByRole('heading', { name: 'A fresh start, Alex.' })).toBeVisible()
}

async function expectAccount(page: Page) {
  await expect(page).toHaveURL('/account')
  await expect(page.getByRole('heading', { name: 'Alex Lane' })).toBeVisible()
  await expect(page.getByText(email, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
})

test('web_project smoke – open the demo workspace', async ({ page }, testInfo) => {
  await demo(page)
  await testInfo.attach('workspace', { body: await page.screenshot(), contentType: 'image/png' })
})

test('IT-01 demo starts with one completed task', async ({ page }) => {
  await demo(page)
  await expect(page.getByText('1/3')).toBeVisible()
  for (const width of [800, 799]) {
    await page.setViewportSize({ width, height: 720 })
    await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(1)
    await expect(page.getByTestId('rail-sign-out-control')).toBeVisible({ visible: width >= 800 })
  }
})

test('IT-02 validate empty and invalid fields, then correct the email', async ({ page }) => {
  const submit = page.getByRole('button', { name: 'Sign in' })
  await submit.click()
  await expect(page.getByText(invalidEmail)).toBeVisible()
  await expect(page.getByText('Enter your password.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveText('Check the highlighted fields to continue.')

  await page.getByLabel('Email address').fill('not-an-email')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await submit.click()
  await expect(page.getByText(invalidEmail)).toBeVisible()
  await expect(page.getByText('Enter your password.')).toBeHidden()

  await page.getByLabel('Email address').fill(email)
  await submit.click()
  await expect(page.getByText('A fresh start, Alex.')).toBeVisible()
})

test('IT-03 Tab advances focus, password visibility preserves value, Enter submits', async ({ page }) => {
  const field = page.getByLabel('Password', { exact: true })
  await page.getByLabel('Email address').fill(email)
  await page.keyboard.press('Tab')
  await expect(field).toBeFocused()
  await field.fill(password)
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(field).toHaveAttribute('type', 'text')
    await expect(field).toHaveValue(password)
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(field).toHaveAttribute('type', 'password')
  }
  await field.press('Enter')
  await expect(page.getByText('A fresh start, Alex.')).toBeVisible()
})

test('IT-04 failed login preserves input and allows retry', async ({ page }) => {
  const user = page.getByLabel('Email address')
  const secret = page.getByLabel('Password', { exact: true })
  const submit = page.getByTestId('submit-button')
  await user.fill(email)
  await secret.fill('incorrect')
  await submit.click()
  await expect(submit).toBeDisabled()
  await expect(user).toBeDisabled()
  await expect(secret).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveText(rejected)
  await expect(user).toHaveValue(email)
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(secret).toHaveValue('incorrect')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await secret.fill(password)
  await submit.click()
  await expect(page.getByText('A fresh start, Alex.')).toBeVisible()
})

test('IT-05 only the email is normalized', async ({ page }) => {
  const user = page.getByLabel('Email address')
  const secret = page.getByLabel('Password', { exact: true })
  const submit = page.getByTestId('submit-button')
  await user.fill(email)
  for (const wrong of ['orbit123!', ' Orbit123! ', 'Orbit123! ']) {
    await secret.fill(wrong)
    await submit.click()
    // Wait for a new submission before matching the same error again.
    await expect(submit).toBeDisabled()
    await expect(page.getByRole('alert')).toHaveText(rejected)
  }
  await user.fill('  ALEX@ORBIT.DEMO  ')
  await secret.fill(password)
  await submit.click()
  await expect(page.getByText('A fresh start, Alex.')).toBeVisible()
})

test('IT-06 validate reset, submit with Enter and log in with original password', async ({ page }) => {
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page.getByText('Forgot your password?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show password' })).toBeHidden()
  await expect(page.locator('form input')).toHaveCount(1)
  await page.getByRole('button', { name: 'Try password reset' }).click()
  await expect(page.getByText(invalidEmail)).toBeVisible()
  const user = page.getByLabel('Email address')
  await user.fill('someone@example.org')
  await user.press('Enter')
  await expect(user).toBeDisabled()
  await expect(page.getByTestId('back-to-sign-in-button')).toBeDisabled()
  await expect(page.getByText('You’re all set.')).toBeVisible()
  const notice = 'Reset request simulated. This demo does not send email or change your password.'
  await expect(page.getByText(notice)).toBeVisible()
  await page.getByRole('button', { name: 'Back to sign in' }).click()
  await expect(page.getByText('Welcome back.')).toBeVisible()
  await user.fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('A fresh start, Alex.')).toBeVisible()
})

test('IT-07 reset cancellation and completion preserve the protected destination', async ({ page }) => {
  await page.goto('/account')
  await expect(page).toHaveURL('/login?from=%2Faccount')
  const forgot = page.getByRole('link', { name: 'Forgot password?' })
  const back = page.getByRole('button', { name: /Back to sign in/ })
  await forgot.click()
  await expect(page).toHaveURL('/forgot-password?from=%2Faccount')
  await back.click()
  await expect(page).toHaveURL('/login?from=%2Faccount')
  await forgot.click()
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Try password reset' }).click()
  await expect(page.getByText('You’re all set.')).toBeVisible()
  await back.click()
  await expect(page).toHaveURL('/login?from=%2Faccount')
  await page.getByRole('button', { name: 'Try demo workspace' }).click()
  await expectAccount(page)
})

test('IT-08 checklist state, progress and all three Account entry points', async ({ page }) => {
  await demo(page)
  const task = (n: number) => page.getByTestId(`task-${n}-checkbox`)
  await expect(page.getByText('1/3')).toBeVisible()
  await expect(task(1)).toBeChecked()
  await task(1).uncheck()
  await expect(page.getByText('0/3')).toBeVisible()
  await expect(task(1)).not.toBeChecked()
  for (const n of [2, 3, 1]) await task(n).check()
  await expect(page.getByText('3/3')).toBeVisible()
  for (const n of [1, 2, 3]) await expect(task(n)).toBeChecked()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
  await expect(page.getByText('Make space for a fresh start')).toHaveCSS('text-decoration-line', 'line-through')
  await expect(page.getByText('20 min')).toBeVisible()
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Account' }).click()
  await expectAccount(page)
  const profile = page.getByRole('link', { name: 'View your profile' })
  const avatar = page.getByRole('button', { name: 'Your account' })
  for (const entry of [profile, avatar]) {
    await page.getByRole('link', { name: 'Overview' }).click()
    await expect(page.getByText('1/3')).toBeVisible()
    await entry.click()
    await expectAccount(page)
  }
})

test('IT-09 sign out protects both routes and demo returns to Account', async ({ page }) => {
  await demo(page)
  await page.getByRole('link', { name: 'View your profile' }).click()
  await expectAccount(page)
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/login?from=%2Faccount')
  await expect(page.getByText('Alex Lane')).toBeHidden()
  await expect(page.getByText('A fresh start, Alex.')).toBeHidden()
  await page.getByRole('button', { name: 'Try demo workspace' }).click()
  await expectAccount(page)
  await page.getByTestId('sign-out-button').click()
  await expect(page).toHaveURL('/login?from=%2Faccount')
  for (const route of ['home', 'account']) {
    await page.goto('/' + route)
    await expect(page).toHaveURL('/login?from=%2F' + route)
    await expect(page.getByText('Welcome back.')).toBeVisible()
  }
})
