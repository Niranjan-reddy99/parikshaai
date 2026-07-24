interface MockSubmitConfirmModalProps {
  answered: number;
  total: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function MockSubmitConfirmModal({
  answered,
  total,
  onConfirm,
  onCancel,
}: MockSubmitConfirmModalProps) {
  const unanswered = total - answered;

  return (
    <div
      className="app-modal-backdrop"
      onClick={onCancel}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        className="app-modal-panel mock-submit-modal"
        onClick={(event) => event.stopPropagation()}
        style={{
          background: 'var(--bg)',
          borderRadius: 16,
          padding: '28px 28px 22px',
          maxWidth: 400,
          width: '100%',
          boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
          border: '1px solid var(--border)',
        }}
      >
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>
            Submit Exam?
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text-sec)', lineHeight: 1.6 }}>
            You have answered <strong style={{ color: 'var(--text)' }}>{answered}</strong> of{' '}
            <strong style={{ color: 'var(--text)' }}>{total}</strong> questions.
            {unanswered > 0 && (
              <span style={{ color: '#d97706' }}>
                {' '}
                {unanswered} question{unanswered !== 1 ? 's' : ''} left unanswered.
              </span>
            )}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-tert)', marginTop: 8 }}>
            This action cannot be undone.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="app-button"
            onClick={onCancel}
            style={{
              flex: 1,
              padding: '0 14px',
              background: 'var(--bg-alt)',
              border: '1px solid var(--border)',
              borderRadius: 9,
              fontSize: 13.5,
              fontWeight: 600,
              color: 'var(--text-sec)',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Continue Exam
          </button>
          <button
            className="app-button app-button-primary"
            onClick={onConfirm}
            style={{
              flex: 1,
              padding: '0 14px',
              background: '#2563eb',
              border: 'none',
              borderRadius: 9,
              fontSize: 13.5,
              fontWeight: 700,
              color: 'white',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}
