export function ProgressSyncNotice({ pending, retry }: { pending: number; retry: () => void }) {
  if (pending === 0) return null;
  return <div role="status" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10,
    padding: '8px 12px', marginBottom: 12, border: '1px solid var(--border)', borderRadius: 10,
    background: 'var(--bg-alt)', color: 'var(--text-sec)', fontSize: 14 }}>
    <span style={{ flex: '1 1 200px' }}>{pending > 0
      ? 'Progress is saved on this device. Waiting to sync.'
      : 'Progress sync needs attention. Please retry.'}</span>
    <button type="button" onClick={retry} style={{ minHeight: 44, padding: '0 12px', borderRadius: 8,
      border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', font: 'inherit', cursor: 'pointer' }}>Retry sync</button>
  </div>;
}
