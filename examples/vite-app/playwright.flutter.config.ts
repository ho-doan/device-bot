import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4183'

export default defineConfig({
  testDir: './automation_test',
  testMatch: '**/*.flutter.ts',
  outputDir: 'test-results/flutter-web',
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4183 --strictPort --outDir ../flutter_app/build/playwright-flutter-web',
    url: baseURL,
  },
  use: {
    baseURL,
    testIdAttribute: 'flt-semantics-identifier',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-flutter-web', open: 'never' }]],
})
