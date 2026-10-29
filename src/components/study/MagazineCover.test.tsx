import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MagazineCover } from './MagazineCover';
vi.mock('../../lib/api', () => ({ API_BASE: 'https://staging.example.test' }));
afterEach(cleanup);
it('uses only a public sample cover and recovers from an unavailable image', () => {
  const view = render(<MagazineCover slug="jan-sept-2026" title="January–September" loading="lazy" />);
  const cover = screen.getByRole('img');
  expect(cover).toHaveAttribute('src', 'https://staging.example.test/magazines/jan-sept-2026/sample/1?thumbnail=true');
  expect(cover).toHaveAttribute('crossorigin', 'anonymous');
  fireEvent.error(cover);
  expect(cover).toHaveAttribute('src', '/study-material/magazine-cover.svg');
  view.rerender(<MagazineCover slug="october-2026" title="October" />);
  expect(cover).toHaveAttribute('src', 'https://staging.example.test/magazines/october-2026/sample/1?thumbnail=true');
});
