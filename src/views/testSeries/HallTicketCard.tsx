import { useState, type CSSProperties } from 'react';
import { CalendarPlus, Download, Send } from 'lucide-react';
import {
  SERIES, downloadCalendar, formatDuration, formatTime, formatDay, seriesLabel, telegramLink, testUrl, whatsappLink,
  type Registration, type TestInfo,
} from '../../lib/testSeries';
import { drawHallTicket, shareCanvas } from '../../lib/testSeriesImages';
import { phCapture } from '../../lib/posthog';
import { ReminderButton } from './ReminderButton';

/* Shown once a student has registered: their hall ticket (roll number, name,
   district, date) with buttons to save it, share the test with friends, add it to
   the calendar and turn on reminders. */

export function HallTicketCard({ test, reg }: { test: TestInfo; reg: Registration }) {
  const [busy, setBusy] = useState(false);
  const te = SERIES.find(s => s.key === test.series)?.te ?? '';

  const save = async () => {
    setBusy(true);
    try {
      const canvas = drawHallTicket({
        title: test.title,
        seriesLabel: seriesLabel(test.series),
        seriesTe: te,
        rollNo: reg.roll_no ?? '—',
        name: reg.name,
        district: reg.district,
        medium: reg.medium,
        opensAt: test.start_opens_at,
        closesAt: test.start_closes_at,
        durationMinutes: test.duration_minutes,
        questionCount: test.question_count,
        url: testUrl(test.slug),
      });
      await shareCanvas(canvas, `hall-ticket-${test.slug}.png`, `My hall ticket for ${test.title}. Free mock on ParikshaGPT: ${testUrl(test.slug)}`, test.title);
      phCapture('test_series_hall_ticket_saved', { slug: test.slug });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ts-card ts-ticket-card ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="ts-ticket-title">
      <div className="ts-ticket">
        <div className="ts-ticket-head">
          <b>ParikshaGPT</b>
          <span className="ts-ticket-tag">HALL TICKET</span>
        </div>
        <h2 id="ts-ticket-title">{test.title}</h2>
        {te && <p className="ts-ticket-te">{te} · ఉచిత ఆల్-ఏపీ మాక్ టెస్ట్</p>}
        <dl>
          <div><dt>Roll no</dt><dd>{reg.roll_no ?? '—'}</dd></div>
          <div><dt>Name</dt><dd>{reg.name}</dd></div>
          {reg.district && <div><dt>District</dt><dd>{reg.district}</dd></div>}
          <div><dt>Date</dt><dd>{formatDay(test.start_opens_at)}</dd></div>
          <div><dt>Start between</dt><dd>{formatTime(test.start_opens_at)} – {formatTime(test.start_closes_at)}</dd></div>
          <div><dt>Time</dt><dd>{formatDuration(test.duration_minutes)}</dd></div>
          <div><dt>Explanations</dt><dd>{reg.medium === 'te' ? 'తెలుగు' : 'English'}</dd></div>
        </dl>
      </div>

      <div className="ts-ticket-actions">
        <button type="button" className="ts-btn" onClick={() => void save()} disabled={busy}>
          <Download size={16} aria-hidden="true" /> {busy ? 'Making…' : 'Save hall ticket'}
        </button>
        <div className="ts-share-row">
          <a className="ts-btn ts-btn-ghost ts-btn-wa" href={whatsappLink(test)} target="_blank" rel="noopener noreferrer"
            onClick={() => phCapture('test_series_shared', { slug: test.slug, to: 'whatsapp', place: 'ticket' })}>
            WhatsApp
          </a>
          <a className="ts-btn ts-btn-ghost" href={telegramLink(test)} target="_blank" rel="noopener noreferrer"
            onClick={() => phCapture('test_series_shared', { slug: test.slug, to: 'telegram', place: 'ticket' })}>
            <Send size={15} aria-hidden="true" /> Telegram
          </a>
        </div>
        <button type="button" className="ts-btn ts-btn-ghost" onClick={() => { downloadCalendar(test); phCapture('test_series_calendar_added', { slug: test.slug }); }}>
          <CalendarPlus size={16} aria-hidden="true" /> Add to calendar
        </button>
        <ReminderButton place="ticket" />
      </div>
    </section>
  );
}
