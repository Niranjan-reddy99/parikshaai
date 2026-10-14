import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

const asDate = (value: string) => new Date(`${value}T12:00:00Z`);
const key = (value: Date) => value.toISOString().slice(0, 10);
const label = (value: string, long = false) => asDate(value).toLocaleDateString("en-IN", {
  day: "numeric", month: long ? "long" : "short", year: "numeric", timeZone: "UTC",
});
const moveDay = (value: string, days: number) => {
  const date = asDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return key(date);
};
const indiaToday = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(value => value.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};

export function CurrentAffairsDateNavigation({ value, availableDates, onChange }: {
  value: string; availableDates: string[]; onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const today = indiaToday();
  const [month, setMonth] = useState(value || availableDates[0] || today);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const start = asDate(month);
  start.setUTCDate(1);
  const year = start.getUTCFullYear();
  const monthIndex = start.getUTCMonth();
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const days = Array.from({ length: count }, (_, i) => key(new Date(Date.UTC(year, monthIndex, i + 1, 12))));
  const previousMonth = key(new Date(Date.UTC(year, monthIndex - 1, 1, 12)));
  const nextMonth = key(new Date(Date.UTC(year, monthIndex + 1, 1, 12)));
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function select(date: string) { onChange(date); close(); }
  return <div className="ca-date-navigation" ref={root} onKeyDown={event => {
    if (event.key === "Escape" && open) { event.preventDefault(); close(); }
  }}>
    <div className="ca-day-controls">
      <button type="button" className="ca-day-arrow" aria-label="Previous day" disabled={!value} onClick={() => onChange(moveDay(value, -1))}>
        <ChevronLeft size={18} />
      </button>
      <button type="button" ref={trigger} className="ca-date-trigger" aria-label={`Choose news date${value ? `: ${label(value)}` : ""}`} aria-expanded={open} aria-controls={id} onClick={() => {
        if (!open) setMonth(value || availableDates[0] || today);
        setOpen(!open);
      }}>
        <CalendarDays size={18} /><span>{value ? label(value) : "Choose date"}</span>
      </button>
      <button type="button" className="ca-day-arrow" aria-label="Next day" disabled={!value || value >= today} onClick={() => onChange(moveDay(value, 1))}>
        <ChevronRight size={18} />
      </button>
    </div>
    <button type="button" className="ca-all-dates" aria-pressed={!value} onClick={() => onChange("")}>All dates</button>
    {open && <div id={id} role="dialog" aria-label="Choose publication date" className="ca-calendar-popover">
      <div className="ca-calendar-top"><strong>Choose a date</strong><button type="button" ref={closeButton} aria-label="Close calendar" onClick={close}><X size={16} /></button></div>
      <div className="ca-calendar-month">
        <button type="button" aria-label="Previous month" onClick={() => setMonth(previousMonth)}><ChevronLeft size={18} /></button>
        <strong>{start.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
        <button type="button" aria-label="Next month" disabled={nextMonth > today} onClick={() => setMonth(nextMonth)}><ChevronRight size={18} /></button>
      </div>
      <div className="ca-calendar-week" aria-hidden="true">{["S", "M", "T", "W", "T", "F", "S"].map((day, i) => <span key={i}>{day}</span>)}</div>
      <div className="ca-calendar-days">
        {Array.from({ length: start.getUTCDay() }, (_, i) => <span key={`space-${i}`} />)}
        {days.map(date => <button type="button" key={date} disabled={date > today} aria-label={`Select ${label(date, true)}`} aria-pressed={date === value} className={`${date === today ? "is-today " : ""}${availableDates.includes(date) ? "has-edition" : ""}`} onClick={() => select(date)}>{asDate(date).getUTCDate()}</button>)}
      </div>
      <div className="ca-calendar-footer"><span><i /> Loaded editions</span><button type="button" onClick={() => select(today)}>Today</button></div>
    </div>}
  </div>;
}
