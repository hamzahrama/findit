import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const password = 'correct-password-123';
const apiBase = 'http://localhost:3001/api/v1';

test('two-user claim, realtime message, and handover journey', async ({ browser, playwright }) => {
  const suffix = randomUUID();
  const accountA = { name: 'Browser Owner', email: `browser-owner-${suffix}@example.invalid`, password };
  const accountB = { name: 'Browser Claimant', email: `browser-claimant-${suffix}@example.invalid`, password };
  const admin = { name: 'Browser Admin', email: `browser-admin-${suffix}@example.invalid`, password };
  const request = await playwright.request.newContext({ baseURL: apiBase });
  const contexts: BrowserContext[] = [];
  let reportId = '';
  let claimId = '';

  async function register(account: typeof accountA) {
    const response = await request.post('/auth/register', { data: account });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  async function login(page: Page, account: typeof accountA) {
    await page.goto('/login');
    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Kata sandi').fill(account.password);
    await page.getByRole('button', { name: /masuk/i }).click();
    await expect(page).toHaveURL(/\/$/);
  }
  try {
    await register(accountA);
    await register(accountB);
    await register(admin);
    await execFileAsync('pnpm', ['exec', 'tsx', 'test/browser-admin-fixture.ts', admin.email], { cwd: '../api' });
    const adminLogin = await request.post('/auth/login', { data: { email: admin.email, password } });
    expect(adminLogin.status()).toBe(200);
    const adminToken = (await adminLogin.json()).accessToken as string;
    const adminRequest = await playwright.request.newContext({
      baseURL: apiBase,
      extraHTTPHeaders: { Authorization: `Bearer ${adminToken}` },
    });
    await expect((await adminRequest.get('/admin/reports')).status()).toBe(200);
    await adminRequest.dispose();


    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    contexts.push(contextA, contextB);
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    await login(pageA, accountA);
    await login(pageB, accountB);

    await pageA.goto('/reports/new');
    await pageA.getByLabel('Barang ditemukan').check();
    await pageA.getByLabel('Nama barang').fill(`Browser E2E item ${suffix}`);
    await pageA.getByLabel('Kategori').selectOption({ label: 'Elektronik' });
    await pageA.getByLabel('Tanggal kejadian').fill('2026-01-15');
    await pageA.getByLabel('Deskripsi').fill('Barang ditemukan untuk browser E2E journey.');
    const locationInput = pageA.getByRole('combobox').first();
    await locationInput.fill('Yogyakarta');
    await pageA.getByRole('option').first().click();
    await pageA.getByRole('button', { name: /kirim laporan/i }).click();
    await expect(pageA.getByRole('status')).toContainText('Laporan berhasil dibuat');

    const reports = await request.get('/reports/my', { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(reports.ok()).toBeTruthy();
    const created = (await request.get('/reports', { params: { search: `Browser E2E item ${suffix}` } })).json();
    reportId = (await created).items[0].id;
    await request.patch(`/admin/reports/${reportId}/approve`, { headers: { Authorization: `Bearer ${adminToken}` } });

    await pageB.goto(`/reports/${reportId}/claim`);
    await pageB.getByLabel('Bukti kepemilikan').fill('Saya dapat membuktikan kepemilikan barang ini.');
    await pageB.getByRole('button', { name: /ajukan klaim/i }).click();
    await expect(pageB.getByRole('status')).toContainText('Klaim berhasil dikirim');
    claimId = (await (await request.get(`/claims/report/${reportId}`, { headers: { Authorization: `Bearer ${adminToken}` } })).json()).items[0].id;

    await pageA.goto(`/claims/${claimId}`);
    await pageA.getByRole('button', { name: 'Setujui klaim' }).click();
    pageA.once('dialog', (dialog) => dialog.accept());
    await expect(pageA.getByText('Klaim disetujui.')).toBeVisible();

    const messagePageA = await contextA.newPage();
    const messagePageB = await contextB.newPage();
    await messagePageA.goto(`/claims/${claimId}/messages`);
    await messagePageB.goto(`/claims/${claimId}/messages`);
    await expect(messagePageA.getByRole('status')).toContainText(/Terhubung|Menghubungkan/);
    await messagePageB.getByLabel('Tulis pesan').fill(`Realtime ${suffix}`);
    await messagePageB.getByRole('button', { name: 'Kirim pesan' }).click();
    await expect(messagePageA.getByText(`Realtime ${suffix}`)).toBeVisible({ timeout: 15_000 });

    await pageA.goto(`/claims/${claimId}`);
    await pageB.goto(`/claims/${claimId}`);
    await pageA.getByRole('button', { name: 'Konfirmasi serah terima' }).click();
    await pageB.getByRole('button', { name: 'Konfirmasi barang diterima' }).click();
    await expect(pageA.getByText('Serah terima selesai')).toBeVisible();
    const finalClaim = await (await request.get(`/claims/${claimId}`, { headers: { Authorization: `Bearer ${adminToken}` } })).json();
    expect(finalClaim.handover.status).toBe('COMPLETED');
    const finalReport = await (await request.get(`/reports/${reportId}`)).json();
    expect(finalReport.status).toBe('RESOLVED');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await request.dispose();
  }
});
