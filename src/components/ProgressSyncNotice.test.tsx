import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProgressSyncNotice } from './ProgressSyncNotice';
it('shows pending saves and lets the user retry; disappears after acknowledgment', () => {
  const retry = vi.fn();
  const { rerender } = render(<ProgressSyncNotice pending={2} retry={retry}/>);
  expect(screen.getByRole('status')).toHaveTextContent('Waiting to sync');
  fireEvent.click(screen.getByRole('button', { name: 'Retry sync' }));
  expect(retry).toHaveBeenCalledOnce();
  rerender(<ProgressSyncNotice pending={0} retry={retry}/>);
  expect(screen.queryByRole('status')).toBeNull();
});
it('does not claim unreadable progress is saved', () => {
  render(<ProgressSyncNotice pending={-1} retry={() => {}}/>);
  expect(screen.getByRole('status')).toHaveTextContent('needs attention');
  expect(screen.getByRole('status')).not.toHaveTextContent('saved on this device');
});
