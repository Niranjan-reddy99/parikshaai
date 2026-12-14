import { describe, it, expect, vi } from 'vitest';
import { useRef, useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sheet, SheetContent, SheetTitle } from './sheet';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';

function Menu({ onChange = () => {} }: { onChange?: (open: boolean) => void }) {
  // same wiring as the phone menu in App.tsx: the menu button is not a SheetTrigger
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" ref={opener} onClick={() => setOpen(true)}>Open navigation</button>
      <Sheet open={open} onOpenChange={(next) => { setOpen(next); onChange(next); }}>
        <SheetContent
          side="left"
          showCloseButton={false}
          aria-describedby={undefined}
          overlayClassName="mobile-drawer-backdrop"
          onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}
        >
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <button type="button">Home</button>
          <button type="button">Practice</button>
        </SheetContent>
      </Sheet>
    </>
  );
}

describe('Sheet (phone menu)', () => {
  it('opens from the left as a named dialog and moves focus into it', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));
    const panel = screen.getByRole('dialog', { name: 'Menu' });
    expect(panel).toHaveAttribute('data-side', 'left');
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    expect(document.querySelector('.mobile-drawer-backdrop')).not.toBeNull();
  });

  it('closes on Escape and gives focus back to the menu button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Menu onChange={onChange} />);
    const opener = screen.getByRole('button', { name: 'Open navigation' });
    await user.click(opener);
    await user.keyboard('{Escape}');
    expect(onChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('keeps Tab inside the open menu', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));
    const panel = screen.getByRole('dialog', { name: 'Menu' });
    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(panel).toContainElement(document.activeElement as HTMLElement);
    }
  });
});

describe('Dialog', () => {
  it('shows a labelled close button by default', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Report this question</DialogTitle>
          <DialogDescription>Tell us what is wrong.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Report this question' })).toHaveAccessibleDescription('Tell us what is wrong.');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
