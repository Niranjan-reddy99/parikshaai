import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary, isUpdateError } from './ErrorBoundary';

vi.mock('../../lib/posthog', () => ({ phCaptureException: vi.fn() }));

function Boom({ message }: { message: string }): never {
  throw new Error(message);
}

describe('isUpdateError', () => {
  it('spots a page file that failed to download after a deploy', () => {
    expect(isUpdateError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/HomeView-abc.js'))).toBe(true);
    expect(isUpdateError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isUpdateError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
  });

  it('does not treat other errors as an update', () => {
    expect(isUpdateError(new TypeError("Cannot read properties of null (reading 'id')"))).toBe(false);
    expect(isUpdateError(null)).toBe(false);
  });
});

describe('ErrorBoundary', () => {
  it('tells the student the app was updated instead of showing the raw error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom message="Failed to fetch dynamically imported module: https://x/assets/BrowseView-1.js" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('ParikshaGPT was updated')).toBeTruthy();
    expect(screen.queryByText(/dynamically imported module/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('shows a plain message for other crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom message="Cannot read properties of null (reading 'id')" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.queryByText(/reading 'id'/)).toBeNull();
  });
});
