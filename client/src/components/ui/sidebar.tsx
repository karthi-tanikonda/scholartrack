import React, { createContext, useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SidebarLinkItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  active?: boolean;
  badge?: string;
  onClick?: () => void;
}

interface SidebarContextProps {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  animate: boolean;
  pinned: boolean;
  setPinned: React.Dispatch<React.SetStateAction<boolean>>;
}

const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return context;
};

export const SidebarProvider = ({
  children,
  open: openProp,
  setOpen: setOpenProp,
  animate = true,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  const [openState, setOpenState] = useState(false);
  const [pinned, setPinned] = useState(false);

  const open = openProp !== undefined ? openProp : openState;
  const setOpen = setOpenProp !== undefined ? setOpenProp : setOpenState;

  return (
    <SidebarContext.Provider value={{ open: open || pinned, setOpen, animate, pinned, setPinned }}>
      {children}
    </SidebarContext.Provider>
  );
};

export const Sidebar = ({
  children,
  open,
  setOpen,
  animate,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  return (
    <SidebarProvider open={open} setOpen={setOpen} animate={animate}>
      {children}
    </SidebarProvider>
  );
};

export const SidebarBody = ({
  className,
  children,
  mobileHeader,
}: {
  className?: string;
  children: React.ReactNode;
  mobileHeader?: React.ReactNode;
}) => {
  return (
    <>
      <DesktopSidebar className={className}>{children}</DesktopSidebar>
      <MobileSidebar className={className} mobileHeader={mobileHeader}>
        {children}
      </MobileSidebar>
    </>
  );
};

export const DesktopSidebar = ({
  className,
  children,
  ...props
}: React.ComponentProps<typeof motion.div>) => {
  const { open, setOpen, animate, pinned } = useSidebar();

  return (
    <motion.aside
      className={cn(
        'hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen px-3.5 py-5 bg-[#FCFBF8]/95 backdrop-blur-md border-r border-[#E4DFD5] shrink-0 z-30 no-print shadow-[4px_0_24px_-14px_rgba(31,41,55,0.08)] overflow-hidden',
        className
      )}
      initial={false}
      animate={{
        width: animate ? (open ? 290 : 76) : 290,
      }}
      transition={{
        duration: 0.22,
        ease: [0.22, 1, 0.36, 1],
      }}
      onMouseEnter={() => {
        if (!pinned) setOpen(true);
      }}
      onMouseLeave={() => {
        if (!pinned) setOpen(false);
      }}
      {...(props as any)}
    >
      {children}
    </motion.aside>
  );
};

export const MobileSidebar = ({
  className,
  children,
  mobileHeader,
  ...props
}: React.ComponentProps<'div'> & { mobileHeader?: React.ReactNode }) => {
  const { open, setOpen } = useSidebar();

  return (
    <>
      <div
        className={cn(
          'h-14 px-4 flex flex-row md:hidden items-center justify-between bg-[#FCFBF8]/95 backdrop-blur-md border-b border-[#E4DFD5] w-full sticky top-0 z-30 no-print'
        )}
        {...props}
      >
        <div className="flex items-center gap-2.5">{mobileHeader}</div>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="p-2 text-[#1F2937] hover:bg-[#EFECE4] rounded-lg ui-transition"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ x: '-100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-100%', opacity: 0 }}
              transition={{ duration: 0.26, ease: 'easeInOut' }}
              className={cn(
                'fixed h-full w-full inset-0 bg-[#FAF8F3] p-6 z-[100] flex flex-col justify-between overflow-y-auto',
                className
              )}
            >
              <button
                type="button"
                className="absolute right-5 top-5 z-50 p-2 text-[#1F2937] hover:bg-[#EFECE4] rounded-lg"
                onClick={() => setOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
};

export const SidebarLink = ({
  link,
  className,
}: {
  link: SidebarLinkItem;
  className?: string;
}) => {
  const { open, setOpen, animate } = useSidebar();

  const content = (
    <>
      <span className="shrink-0 flex items-center justify-center w-5 h-5">{link.icon}</span>
      <motion.span
        animate={{
          display: animate ? (open ? 'inline-block' : 'none') : 'inline-block',
          opacity: animate ? (open ? 1 : 0) : 1,
        }}
        transition={{ duration: 0.15 }}
        className="text-sm font-medium group-hover/sidebar:translate-x-0.5 transition duration-150 whitespace-nowrap truncate flex-1 text-left"
      >
        {link.label}
      </motion.span>
      {link.badge && open && (
        <span className="text-[11px] px-2 py-0.5 bg-[#FAF8F3] border border-[#E4DFD5] text-[#5F6670] rounded-md shrink-0">
          {link.badge}
        </span>
      )}
    </>
  );

  const baseClass = cn(
    'flex items-center gap-3 group/sidebar px-3 py-2.5 rounded-[10px] ui-transition w-full',
    open ? 'justify-start' : 'justify-center',
    link.active
      ? 'bg-[#DCE8F5]/90 text-[#22415E] font-semibold shadow-[0_1px_3px_rgba(74,123,167,0.12)]'
      : 'text-[#1F2937] hover:bg-[#FFFFFF]/80',
    className
  );

  if (link.onClick) {
    return (
      <button
        type="button"
        onClick={() => {
          link.onClick?.();
          if (window.innerWidth < 768) setOpen(false);
        }}
        className={baseClass}
        title={!open ? link.label : undefined}
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      to={link.href}
      onClick={() => {
        if (window.innerWidth < 768) setOpen(false);
      }}
      className={baseClass}
      title={!open ? link.label : undefined}
    >
      {content}
    </Link>
  );
};
