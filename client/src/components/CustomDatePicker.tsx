import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface CustomDatePickerProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  required?: boolean;
  allowClear?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIsoDate(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function formatDisplayDate(iso: string): string {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  return `${dt.getDate()} ${MONTH_NAMES[dt.getMonth()].slice(0, 3)} ${dt.getFullYear()}`;
}

export function CustomDatePicker({
  id,
  value,
  onChange,
  placeholder = 'Select date...',
  required = false,
  allowClear,
  size = 'md',
  className = '',
  ariaLabel,
}: CustomDatePickerProps) {
  const canClear = allowClear ?? !required;
  const parsedValue = parseIsoDate(value);
  const today = useMemo(() => new Date(), []);
  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(
    parsedValue ? parsedValue.getFullYear() : today.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState(
    parsedValue ? parsedValue.getMonth() : today.getMonth()
  );
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (parsedValue) {
      setViewYear(parsedValue.getFullYear());
      setViewMonth(parsedValue.getMonth());
    }
  }, [value]);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popWidth = 288;
    const popHeight = popoverRef.current?.offsetHeight || 340;
    const margin = 12;

    const fitsBelow = rect.bottom + 6 + popHeight <= window.innerHeight - margin;
    const fitsAbove = rect.top - 6 - popHeight >= margin;

    let top: number;
    if (fitsBelow) {
      top = rect.bottom + 6;
    } else if (fitsAbove) {
      top = rect.top - 6 - popHeight;
    } else {
      top = Math.max(margin, window.innerHeight - popHeight - margin);
    }

    const left = Math.min(Math.max(margin, rect.left), window.innerWidth - popWidth - margin);
    setCoords({ top, left });
  };

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
    } else {
      setCoords(null);
    }
  }, [open, viewMonth, viewYear]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      day: number;
      iso: string;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({
        day: dayNum,
        iso: toIsoDate(prevYear, prevMonth, dayNum),
        inCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: toIsoDate(viewYear, viewMonth, d),
        inCurrentMonth: true,
      });
    }

    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({
        day: d,
        iso: toIsoDate(nextYear, nextMonth, d),
        inCurrentMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const sizeClasses =
    size === 'sm'
      ? 'px-2.5 py-1.5 text-xs min-h-[34px]'
      : 'px-3.5 py-2.5 text-sm min-h-[42px]';

  return (
    <div className={`relative ${className}`}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          value={value}
          onChange={() => {}}
          aria-hidden="true"
          className="sr-only"
        />
      )}

      <button
        id={id}
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            updatePosition();
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 text-left bg-[#FCFBF8] border rounded-[10px] ui-transition ${sizeClasses} ${
          open
            ? 'border-[#4A7BA7] ring-2 ring-[#DCE8F5] bg-[#FFFFFF]'
            : 'border-[#DDD7CA] hover:border-[#4A7BA7]/70'
        }`}
      >
        <span className={`truncate ${value ? 'text-[#1F2937] font-medium' : 'text-[#5F6670]'}`}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {canClear && value && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear date"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 text-[#5F6670] hover:text-[#94483E] rounded"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <CalendarIcon className="w-4 h-4 text-[#4A7BA7]" />
        </span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 288,
            }}
            className="z-[110] bg-[#FFFFFF] border border-[#E4DFD5] rounded-xl shadow-[0_14px_34px_-6px_rgba(31,41,55,0.16)] overflow-y-auto max-h-[calc(100vh-24px)]"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 bg-[#FAF8F3] border-b border-[#E4DFD5] flex items-center justify-between">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="p-1.5 text-[#5F6670] hover:text-[#1F2937] hover:bg-[#EFECE4] rounded-lg ui-transition"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-sm font-semibold text-[#1F2937]">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </div>

              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="p-1.5 text-[#5F6670] hover:text-[#1F2937] hover:bg-[#EFECE4] rounded-lg ui-transition"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Grid */}
            <div className="p-3">
              <div className="grid grid-cols-7 mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="text-center text-[11px] font-semibold text-[#5F6670] py-1"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell) => {
                  const isSelected = value.slice(0, 10) === cell.iso;
                  const isToday = cell.iso === todayIso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        onChange(cell.iso);
                        setOpen(false);
                      }}
                      className={`h-7 text-xs rounded-lg ui-transition flex items-center justify-center ${
                        isSelected
                          ? 'bg-[#4A7BA7] text-white font-semibold hover:bg-[#3A658C]'
                          : isToday
                          ? 'bg-[#DCE8F5]/75 text-[#2F5375] font-semibold border border-[#4A7BA7]/40 hover:bg-[#DCE8F5]'
                          : cell.inCurrentMonth
                          ? 'text-[#1F2937] hover:bg-[#FAF8F3]'
                          : 'text-[#9CA3AF] hover:bg-[#FAF8F3]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-3.5 py-2.5 bg-[#FAF8F3] border-t border-[#E4DFD5] flex items-center justify-between text-xs">
              {canClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="font-medium text-[#5F6670] hover:text-[#94483E] px-2 py-1 rounded-md hover:bg-[#F6EAE8] ui-transition"
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setOpen(false);
                }}
                className="font-semibold text-[#4A7BA7] hover:text-[#3A658C] px-2.5 py-1 rounded-md hover:bg-[#DCE8F5]/60 ui-transition"
              >
                Today
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
