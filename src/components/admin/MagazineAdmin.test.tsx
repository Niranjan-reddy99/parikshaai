import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MagazineAdmin } from '../../../frontend/src/MagazineAdmin';
const state = vi.hoisted(() => ({ base: 'http://127.0.0.1:8000', request: vi.fn() }));
vi.mock('../../../frontend/src/lib/adminApi', () => ({ get API_BASE() { return state.base; } }));
vi.mock('../../../frontend/src/lib/magazineApi', async original => ({ ...await original<typeof import('../../../frontend/src/lib/magazineApi')>(), magazineAdminRequest: state.request }));
beforeEach(() => {
  state.base = 'http://127.0.0.1:8000'; state.request.mockReset();
  state.request.mockImplementation((path: string) => Promise.resolve(path === '/admin/magazines' ? { items: [] } : { page_count: 44, published: false }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('accepts a PDF locally and sends metadata to the local conversion route', async () => {
  render(<MagazineAdmin />);
  await screen.findByText(/Connected\. Choose/);
  const picker = screen.getByLabelText('Magazine PDF or prepared ZIP');
  expect(picker).toHaveAttribute('accept', expect.stringContaining('.pdf'));
  fireEvent.change(picker, { target: { files: [new File(['%PDF-fixture'], 'my-magazine.pdf', { type: 'application/pdf' })] } });
  expect(screen.getByRole('button', { name: 'Prepare PDF & import draft' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Magazine title'), { target: { value: 'January September Revision' } });
  fireEvent.change(screen.getByLabelText('Issue month'), { target: { value: '2026-09' } });
  fireEvent.click(screen.getByRole('button', { name: 'Prepare PDF & import draft' }));
  await screen.findByText('Draft imported: 44 pages. It is not published yet.');
  const call = state.request.mock.calls.find(([path]) => path.endsWith('/import-pdf'))!;
  expect(call[1].body.get('file').name).toBe('my-magazine.pdf');
  expect(call[1].body.get('title')).toBe('January September Revision');
  expect(call[1].body.get('month')).toBe('2026-09');
  expect(call[1].body.get('sample_pages')).toBe('4');
  expect(state.request.mock.calls.some(([path]) => path.includes('/publication'))).toBe(false);
});
it('never sends source PDF bytes to a hosted backend', async () => {
  state.base = 'https://hosted.example.test';
  render(<MagazineAdmin />); await screen.findByText(/Connected\. Choose/);
  const picker = screen.getByLabelText('Prepared page ZIP');
  expect(picker).not.toHaveAttribute('accept', expect.stringContaining('.pdf'));
  // Browser accept filters are not security controls: test a forced PDF too.
  fireEvent.change(picker, { target: { files: [new File(['%PDF-fixture'], 'test.pdf', { type: 'application/pdf' })] } });
  fireEvent.change(screen.getByLabelText('Magazine title'), { target: { value: 'Test issue' } });
  fireEvent.click(screen.getByRole('button', { name: 'Prepare PDF & import draft' }));
  await screen.findByRole('alert');
  expect(state.request.mock.calls.every(([path]) => ['/admin/magazines', '/admin/magazines/storage-usage', '/admin/magazines/download-pdfs'].includes(path))).toBe(true);
});
it('keeps confirmed import success when refreshing the list fails', async () => {
  render(<MagazineAdmin />); await screen.findByText(/Connected\. Choose/);
  state.request.mockImplementation((path: string) => path === '/admin/magazines' ? Promise.reject(new Error('offline')) : Promise.resolve({ page_count: 44 }));
  fireEvent.change(screen.getByLabelText('Magazine PDF or prepared ZIP'), { target: { files: [new File(['zip'], 'pages.zip', { type: 'application/zip' })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Import draft' }));
  await screen.findByText(/The draft was saved/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Import draft' })).toBeDisabled();
});
it('surfaces the backend recovery message and offers refresh', async () => {
  state.request.mockRejectedValue(new Error('Cannot connect to the private admin backend at http://127.0.0.1:8000. Start the staging admin backend, then click Refresh issues.'));
  render(<MagazineAdmin />);
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh issues' })).toBeEnabled());
});

it('attaches the original to the existing issue without reimporting its preview', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  state.request.mockImplementation((path: string) => Promise.resolve(path === '/admin/magazines' ? { items: [{ slug: 'october-2026', title: 'October issue', page_count: 44, published: true }] } : { items: [], ready: true }));
  render(<MagazineAdmin />); await screen.findByText(/Connected\. Choose/);
  const pdf = new File(['%PDF-original'], 'original.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Download PDF for October issue'), { target: { files: [pdf] } });
  await screen.findByText(/Original PDF attached in private R2 storage/);
  const upload = state.request.mock.calls.find(([path]) => path.endsWith('/download-pdf'))!;
  expect(upload[1].body.get('file')).toBe(pdf);
  expect(state.request.mock.calls.some(([path]) => path.includes('/import') || path.includes('/prepare-sale'))).toBe(false);
});
it('does not upload a replacement after the operator cancels review', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  state.request.mockImplementation((path: string) => Promise.resolve(path === '/admin/magazines' ? { items: [{ slug: 'october-2026', title: 'October issue', page_count: 44, published: true }] } : { items: [] }));
  render(<MagazineAdmin />); await screen.findByText(/Connected\. Choose/);
  fireEvent.change(screen.getByLabelText('Download PDF for October issue'), { target: { files: [new File(['%PDF'], 'original.pdf')] } });
  expect(state.request.mock.calls.some(([path]) => path.endsWith('/download-pdf'))).toBe(false);
});
