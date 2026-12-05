import { ArrowLeft, Clock3, Grid3X3, Send } from 'lucide-react';
import { formatTime } from '../../lib/utils';
import { displayPaperName } from '../../components/papers/paperUtils';
import '../../styles/play/exam.css';

interface MockTopBarProps {
  examTimer: number;
  /** Kept for callers that still pass them; the bar picks its own colours from the time left. */
  timerColor?: string;
  timerCritical: boolean;
  onSubmit: () => void;
  onBack?: () => void;
  examName?: string;
  year?: number;
  answered?: number;
  total?: number;
  navigatorOpen?: boolean;
  onToggleNavigator?: () => void;
}

export function MockTopBar({
  examTimer,
  timerCritical,
  onSubmit,
  onBack,
  examName = '',
  year = 0,
  answered = 0,
  total = 0,
  navigatorOpen = false,
  onToggleNavigator,
}: MockTopBarProps) {
  const timerState = timerCritical ? 'critical' : examTimer < 600 ? 'warn' : 'ok';
  const title = examName && !examName.includes('::') ? displayPaperName(examName) : 'Exam';
  const share = total > 0 ? Math.min(100, (answered / total) * 100) : 0;

  return (
    <header className="mk-bar">
      <div className="mk-bar-top">
        {onBack && (
          <button type="button" className="mk-back" onClick={onBack} aria-label="Exit exam">
            <ArrowLeft size={18} />
          </button>
        )}
        <div className="mk-bar-title">
          <small>Exam mode{year > 0 ? ` · ${year}` : ''}</small>
          <h1 title={title}>{title}</h1>
        </div>
        <div className="mk-timer" data-state={timerState} role="timer" aria-label={`Time left ${formatTime(examTimer)}`}>
          <Clock3 size={17} aria-hidden="true" />
          <b>{formatTime(examTimer)}</b>
          <small>left</small>
        </div>
        <button type="button" className="mk-submit mk-submit-wide" onClick={onSubmit}>
          <Send size={15} aria-hidden="true" /> Submit exam
        </button>
      </div>

      <div className="mk-bar-bottom">
        <div className="mk-answered">
          <span><b>{answered}</b> of {total} answered</span>
          <div className="mk-answered-track" aria-hidden="true"><i style={{ width: `${share}%` }} /></div>
        </div>
        {onToggleNavigator && (
          <button
            type="button"
            className="mk-toggle"
            onClick={onToggleNavigator}
            aria-pressed={navigatorOpen}
            aria-label={navigatorOpen ? 'Hide question list' : 'Show question list'}
          >
            <Grid3X3 size={15} aria-hidden="true" /> {navigatorOpen ? 'Hide questions' : 'Questions'}
          </button>
        )}
        <button type="button" className="mk-submit mk-submit-narrow" onClick={onSubmit}>
          <Send size={14} aria-hidden="true" /> Submit
        </button>
      </div>
    </header>
  );
}
