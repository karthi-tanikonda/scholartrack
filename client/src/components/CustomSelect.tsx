import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CustomSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
  onOpenChange?: (open: boolean) => void;
}

export function CustomSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select an option...',
  disabled = false,
  size = 'md',
  className = '',
  ariaLabel,
  onOpenChange,
}: CustomSelectProps) {
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setOpenState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      onOpenChange?.(resolved);
      return resolved;
    });
  };
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  const computeCoords = useCallback(() => {
    if (!triggerRef.current) return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(260, Math.max(1, options.length) * 42 + 16);
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const width = Math.max(rect.width, 160);
    const margin = 12;
    const clampedLeft = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
    return {
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: clampedLeft,
      width,
      openUp,
    };
  }, [options.length]);

  const updatePosition = useCallback(() => {
    const next = computeCoords();
    if (next) setCoords(next);
  }, [computeCoords]);

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
    } else {
      setCoords(null);
    }
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const sizeClasses =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs min-h-[34px]'
      : 'px-3.5 py-2.5 text-sm min-h-[42px]';

  return (
    <div className={`relative ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          if (!open) {
            const nextCoords = computeCoords();
            if (nextCoords) setCoords(nextCoords);
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 text-left bg-[#FFFFFF]/90 backdrop-blur-sm border rounded-[10px] ui-transition shadow-[0_1px_2px_rgba(31,41,55,0.03)] ${sizeClasses} ${
          open
            ? 'border-[#4A7BA7] ring-2 ring-[#DCE8F5]'
            : 'border-[#DDD7CA] hover:border-[#4A7BA7]/70'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span className={`truncate ${selected ? 'text-[#1F2937] font-medium' : 'text-[#5F6670]'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#5F6670] shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#4A7BA7]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="z-[100] py-1.5 bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCD5C7] rounded-[12px] shadow-[0_12px_32px_-6px_rgba(31,41,55,0.14)] max-h-64 overflow-y-auto"
          >
            {options.length === 0 ? (
              <div className="px-3.5 py-2.5 text-xs text-[#5F6670]">No options available</div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 ui-transition ${
                      isSelected
                        ? 'bg-[#DCE8F5]/80 text-[#22415E] font-medium'
                        : 'text-[#1F2937] hover:bg-[#FAF8F3]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-[#5F6670] truncate">{opt.sublabel}</div>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#4A7BA7] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
