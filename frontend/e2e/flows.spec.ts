import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'samples');

async function waitForReport(page: Page) {
  await expect(page).toHaveURL(/\/report\//, { timeout: 150_000 });
  await expect(page.getByRole('heading', { name: 'Analysis report' })).toBeVisible();
}

test('paste a scam SMS and get an explained report', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Check Before You Trust.' })).toBeVisible();
  await page
    .getByLabel('Text or link to check')
    .fill(
      'Dear Customer, your SBI account will be blocked today due to pending KYC. Share the OTP sent to you to avoid suspension.',
    );
  await page.getByRole('button', { name: /Analyze Now/ }).click();
  await waitForReport(page);
  await expect(page.getByRole('status').filter({ hasText: /risk/ }).first()).toContainText(
    /High risk|Critical risk/,
  );
  await expect(page.getByText('Request for OTP, PIN, CVV or password').first()).toBeVisible();
  await expect(page.getByText('Not available')).toBeVisible(); // fraud probability
  await expect(page.locator('mark').first()).toBeVisible(); // highlighted spans
  // Saved to local history
  await page.goto('/history');
  await expect(page.getByRole('list').getByRole('link').first()).toBeVisible();
});

test('upload a scam screenshot (OCR)', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(join(SAMPLES, 'scam_screenshot.png'));
  await page.getByRole('button', { name: /Analyze Now/ }).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await waitForReport(page);
  await expect(page.getByText(/ocr_text/).first()).toBeVisible();
  await expect(page.getByText('KYC / PAN / Aadhaar update request').first()).toBeVisible();
});

test('upload a fake offer-letter PDF', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(join(SAMPLES, 'fake_offer_letter.pdf'));
  await page.getByRole('button', { name: /Analyze Now/ }).click();
  await waitForReport(page);
  await expect(
    page.getByText('Payment demanded for a job, training, kit or registration').first(),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /Download PDF/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^detecto-report-.*\.pdf$/);
});

test('a link to a cloud-metadata address is blocked, not fetched', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Text or link to check').fill('http://169.254.169.254/latest/meta-data/');
  await page.getByRole('button', { name: /Analyze Now/ }).click();
  await waitForReport(page);
  await expect(page.getByText(/SSRF protection/)).toBeVisible();
  await expect(
    page.getByText('Nothing from this submission was sent to any external service.'),
  ).toBeVisible();
});

test('an unreadable file yields "could not analyze", never "safe"', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(join(SAMPLES, 'corrupt_image.png'));
  await page.getByRole('button', { name: /Analyze Now/ }).click();
  await waitForReport(page);
  await expect(page.getByText('Inconclusive').first()).toBeVisible();
  await expect(page.getByText(/not a sign that it is safe/).first()).toBeVisible();
});
