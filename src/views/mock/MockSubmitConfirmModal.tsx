import { useRef } from 'react';
import { Send } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import '../../styles/play/exam.css';

interface MockSubmitConfirmModalProps {
  answered: number;
  total: number;
  marked?: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function MockSubmitConfirmModal({
  answered,
  total,
  marked = 0,
  onConfirm,
  onCancel,
}: MockSubmitConfirmModalProps) {
  const unanswered = Math.max(0, total - answered);
  const keepGoingRef = useRef<HTMLButtonElement>(null);
  // the exam timer re-renders the parent every second, so keep the latest
  // handler in a ref
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  // Escape and a tap outside both mean "keep going".
  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancelRef.current(); }}>
      <DialogContent
        className="mk-modal block"
        overlayClassName="mk-modal-backdrop"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          // start on the safe choice, so Enter never submits by accident
          event.preventDefault();
          keepGoingRef.current?.focus();
        }}
      >
        <span className="mk-modal-icon" aria-hidden="true"><Send size={22} /></span>
        <DialogTitle asChild><h2>Submit your exam?</h2></DialogTitle>
        <DialogDescription asChild>
          <p>You can't change your answers after this. Your score and the answer review come next.</p>
        </DialogDescription>

        <ul className="mk-modal-stats">
          <li data-tone="teal"><b>{answered}</b><span>Answered</span></li>
          <li data-tone={unanswered > 0 ? 'amber' : undefined}><b>{unanswered}</b><span>Not answered</span></li>
          <li data-tone={marked > 0 ? 'violet' : undefined}><b>{marked}</b><span>Marked</span></li>
        </ul>
        {unanswered > 0 && (
          <p className="mk-modal-warn">
            {unanswered} question{unanswered === 1 ? ' is' : 's are'} still empty.
          </p>
        )}

        <div className="mk-modal-actions">
          <button type="button" ref={keepGoingRef} className="mk-btn mk-btn-ghost" onClick={onCancel}>Keep going</button>
          <button type="button" className="mk-btn" onClick={onConfirm}>Submit exam</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
