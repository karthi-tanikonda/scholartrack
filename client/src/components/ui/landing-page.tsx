import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  FileSpreadsheet,
  Mic,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Globe from '@/components/ui/globe';
import { cn } from '@/lib/utils';

export interface ScrollGlobeSection {
  id: string;
  badge?: string;
  title: string;
  subtitle?: string;
  description: string;
  align?: 'left' | 'center' | 'right';
  features?: { title: string; description: string; icon?: React.ReactNode }[];
  actions?: { label: string; variant: 'primary' | 'secondary'; onClick?: () => void }[];
}

export interface ScrollGlobeProps {
  sections: ScrollGlobeSection[];
  globeConfig?: {
    positions: {
      top: string;
      left: string;
      scale: number;
    }[];
  };
  className?: string;
  transitionClassName?: string;
  isExiting?: boolean;
  onSignIn?: () => void;
  onSignUp?: () => void;
}

const defaultGlobeConfig = {
  positions: [
    { top: '52%', left: '74%', scale: 1.18 }, // Hero: balanced right
    { top: '50%', left: '50%', scale: 1.15 }, // Mentorship: centered backdrop
    { top: '52%', left: '78%', scale: 1.25 }, // Research & Voice: right backdrop
    { top: '50%', left: '50%', scale: 1.32 }, // CTA: centered backdrop
  ],
};

const parsePercent = (str: string): number => parseFloat(str.replace('%', ''));

export function ScrollGlobe({
  sections,
  globeConfig = defaultGlobeConfig,
  className,
  transitionClassName,
  isExiting = false,
  onSignIn,
  onSignUp,
}: ScrollGlobeProps) {
  const [activeSection, setActiveSection] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [globeTransform, setGlobeTransform] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const animationFrameId = useRef<number | undefined>(undefined);

  const calculatedPositions = useMemo(() => {
    return globeConfig.positions.map((pos) => ({
      top: parsePercent(pos.top),
      left: parsePercent(pos.left),
      scale: pos.scale,
    }));
  }, [globeConfig.positions]);

  const updateScrollPosition = useCallback(() => {
    const scrollTop = window.pageYOffset;
    const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(Math.max(scrollTop / docHeight, 0), 1);
    setScrollProgress(progress);

    const viewportCenter = window.innerHeight / 2;
    let newActiveSection = 0;
    let minDistance = Infinity;

    sectionRefs.current.forEach((ref, index) => {
      if (ref) {
        const rect = ref.getBoundingClientRect();
        const sectionCenter = rect.top + rect.height / 2;
        const distance = Math.abs(sectionCenter - viewportCenter);
        if (distance < minDistance) {
          minDistance = distance;
          newActiveSection = index;
        }
      }
    });

    const currentPos =
      calculatedPositions[Math.min(newActiveSection, calculatedPositions.length - 1)];
    const transform = `translate3d(${currentPos.left}vw, ${currentPos.top}vh, 0) translate3d(-50%, -50%, 0) scale3d(${currentPos.scale}, ${currentPos.scale}, 1)`;
    setGlobeTransform(transform);
    setActiveSection(newActiveSection);
  }, [calculatedPositions]);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        animationFrameId.current = requestAnimationFrame(() => {
          updateScrollPosition();
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    updateScrollPosition();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, [updateScrollPosition]);

  useEffect(() => {
    const initialPos = calculatedPositions[0];
    setGlobeTransform(
      `translate3d(${initialPos.left}vw, ${initialPos.top}vh, 0) translate3d(-50%, -50%, 0) scale3d(${initialPos.scale}, ${initialPos.scale}, 1)`
    );
  }, [calculatedPositions]);

  const scrollToSection = (index: number) => {
    sectionRefs.current[index]?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative w-full overflow-x-clip min-h-screen text-[#1F2937] transition-opacity duration-200',
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100',
        className
      )}
    >
      {/* Top Scroll Progress Bar */}
      <div className="fixed top-0 left-0 w-full h-1 bg-[#E4DFD5]/60 z-50">
        <div
          className="h-full bg-[#4A7BA7] will-change-transform"
          style={{
            transform: `scaleX(${scrollProgress})`,
            transformOrigin: 'left center',
            transition: 'transform 150ms ease-out',
          }}
        />
      </div>

      {/* Persistent ScholarTrack Header Bar with Sign In / Create Account */}
      <header className="fixed top-1 left-0 right-0 z-40 px-4 sm:px-8 pt-2">
        <div className="max-w-7xl mx-auto glass-warm border border-[#E4DFD5] rounded-2xl px-4 sm:px-6 py-3 flex items-center justify-between gap-4 shadow-[0_6px_24px_-8px_rgba(31,41,55,0.08)]">
          <button
            type="button"
            onClick={() => scrollToSection(0)}
            className="flex items-center gap-3 text-left group"
          >
            <img
              src="/logo-mark.png"
              alt="ScholarTrack"
              className="w-9 h-9 object-contain shrink-0 ui-transition group-hover:scale-105"
            />
            <div>
              <div className="text-base sm:text-lg font-bold tracking-tight leading-tight">
                <span className="text-[#1F2937]">Scholar</span>
                <span className="text-[#4A7BA7]">Track</span>
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#5F6670] hidden sm:block">
                Project &amp; Research Tracker
              </div>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-1 text-sm">
            {sections.map((sec, idx) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(idx)}
                className={cn(
                  'px-3 py-1.5 rounded-lg font-medium ui-transition',
                  activeSection === idx
                    ? 'bg-[#DCE8F5]/85 text-[#22415E]'
                    : 'text-[#5F6670] hover:text-[#1F2937] hover:bg-[#FFFFFF]/70'
                )}
              >
                {sec.badge || sec.title}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            {onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[#1F2937] bg-[#FFFFFF]/90 border border-[#DDD7CA] hover:border-[#4A7BA7] hover:bg-[#FAF8F3] rounded-[10px] ui-transition"
              >
                Sign In
              </button>
            )}
            {onSignUp && (
              <button
                type="button"
                onClick={onSignUp}
                className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition"
              >
                Create Account
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Right-Side Section Dot Navigation with Auto-Hiding Labels */}
      <div className="hidden sm:flex fixed right-4 lg:right-8 top-1/2 -translate-y-1/2 z-40">
        <div className="space-y-4 lg:space-y-5 relative">
          {sections.map((section, index) => (
            <div key={section.id} className="relative group">
              <div
                key={`${section.id}-${activeSection === index ? 'active' : 'idle'}`}
                className={cn(
                  'absolute right-6 lg:right-8 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap',
                  'glass-surface border border-[#E4DFD5] shadow-md text-[#1F2937] pointer-events-none',
                  activeSection === index ? 'animate-fadeOut' : 'opacity-0 group-hover:opacity-100 ui-transition'
                )}
              >
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#4A7BA7]" />
                  <span>{section.badge || `Section ${index + 1}`}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToSection(index)}
                className={cn(
                  'relative w-3 h-3 rounded-full border-2 ui-transition hover:scale-125',
                  activeSection === index
                    ? 'bg-[#4A7BA7] border-[#4A7BA7] shadow-sm'
                    : 'bg-[#FFFFFF]/80 border-[#B9C7D6] hover:border-[#4A7BA7]'
                )}
                aria-label={`Go to ${section.badge || `section ${index + 1}`}`}
              />
            </div>
          ))}
          <div className="absolute left-1/2 top-1 bottom-1 w-px bg-gradient-to-b from-transparent via-[#4A7BA7]/25 to-transparent -translate-x-1/2 -z-10" />
        </div>
      </div>

      {/* Smoothly Repositioning Interactive Globe (strictly behind readable content) */}
      <div
        className="fixed top-0 left-0 z-0 pointer-events-none will-change-transform transition-all duration-[1400ms] ease-[cubic-bezier(0.23,1,0.32,1)]"
        style={{
          transform: globeTransform,
          opacity: activeSection === 1 || activeSection === 3 ? 0.38 : 0.85,
        }}
      >
        <div className="scale-75 sm:scale-90 lg:scale-100">
          <Globe />
        </div>
      </div>

      {/* Scroll Sections */}
      <div className={cn('relative z-20', transitionClassName)}>
      {sections.map((section, index) => (
        <section
          key={section.id}
          ref={(el) => {
            sectionRefs.current[index] = el;
          }}
          className={cn(
            'relative min-h-screen flex flex-col justify-center px-5 sm:px-8 lg:px-14 z-20 pt-24 pb-16',
            'w-full max-w-7xl mx-auto',
            section.align === 'center' && 'items-center text-center',
            section.align === 'right' && 'items-end text-right',
            section.align !== 'center' && section.align !== 'right' && 'items-start text-left'
          )}
        >
          <div
            className={cn(
              'w-full transition-all duration-700',
              section.align === 'center' ? 'max-w-3xl' : 'max-w-2xl lg:max-w-3xl'
            )}
          >
            {index === 0 && (
              <div className="mb-6 inline-flex items-center gap-3 px-3.5 py-2 glass-surface border border-[#E4DFD5] rounded-xl shadow-sm">
                <img src="/logo-mark.png" alt="ScholarTrack" className="w-7 h-7 object-contain" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
                  ScholarTrack · Team &amp; Mentor Workspace
                </span>
              </div>
            )}

            {index !== 0 && section.badge && (
              <div
                className={cn(
                  'mb-4 inline-flex items-center gap-2 px-3 py-1 bg-[#DCE8F5]/85 border border-[#BBD1E8] rounded-lg text-xs font-semibold text-[#2F5375]',
                  section.align === 'center' && 'mx-auto'
                )}
              >
                {section.badge}
              </div>
            )}

            <h1
              className={cn(
                'font-bold mb-5 leading-[1.1] tracking-tight text-[#1F2937]',
                index === 0
                  ? 'text-4xl sm:text-5xl lg:text-6xl'
                  : 'text-3xl sm:text-4xl lg:text-5xl'
              )}
            >
              {section.subtitle ? (
                <div className="space-y-1.5">
                  <div>{section.title}</div>
                  <div className="text-[#4A7BA7] text-[0.68em] font-semibold">
                    {section.subtitle}
                  </div>
                </div>
              ) : (
                section.title
              )}
            </h1>

            <div
              className={cn(
                'text-[#5F6670] leading-relaxed mb-8 text-base sm:text-lg',
                section.align === 'center' ? 'max-w-2xl mx-auto text-center' : 'max-w-xl'
              )}
            >
              <p>{section.description}</p>
              {index === 0 && (
                <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#5F6670] mt-5">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-[#4A7BA7]" />
                    <span>Capacity-Locked Team Rooms</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-[#5E8B7E]" />
                    <span>Scroll to Explore Features</span>
                  </div>
                </div>
              )}
            </div>

            {section.features && (
              <div className="grid grid-cols-1 gap-3.5 mb-8 text-left">
                {section.features.map((feature) => (
                  <div
                    key={feature.title}
                    className="group p-5 rounded-2xl border border-[#E4DFD5] glass-surface hover:border-[#4A7BA7]/70 shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)] ui-transition hover:-translate-y-0.5"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-9 h-9 rounded-xl bg-[#DCE8F5]/80 text-[#2F5375] flex items-center justify-center shrink-0 mt-0.5">
                        {feature.icon || <div className="w-2 h-2 rounded-full bg-[#4A7BA7]" />}
                      </div>
                      <div className="flex-1 space-y-1 min-w-0">
                        <h3 className="font-semibold text-[#1F2937] text-base">{feature.title}</h3>
                        <p className="text-[#5F6670] leading-relaxed text-sm">
                          {feature.description}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {section.actions && (
              <div
                className={cn(
                  'flex flex-col sm:flex-row flex-wrap gap-3.5',
                  section.align === 'center' && 'justify-center',
                  section.align === 'right' && 'justify-end',
                  (!section.align || section.align === 'left') && 'justify-start'
                )}
              >
                {section.actions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className={cn(
                      'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[10px] font-semibold text-sm sm:text-base ui-transition w-full sm:w-auto',
                      action.variant === 'primary'
                        ? 'bg-[#4A7BA7] text-white hover:bg-[#3A658C] shadow-sm'
                        : 'border border-[#DDD7CA] glass-surface hover:border-[#4A7BA7] hover:bg-[#FAF8F3] text-[#1F2937]'
                    )}
                  >
                    <span>{action.label}</span>
                    {action.variant === 'primary' && <ArrowRight className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [isLeaving, setIsLeaving] = useState(false);

  const navigateSmooth = (to: string) => {
    if (isLeaving) return;
    setIsLeaving(true);
    setTimeout(() => {
      navigate(to);
    }, 220);
  };

  const goSignIn = () => navigateSmooth('/auth?mode=login');
  const goSignUp = () => navigateSmooth('/auth?mode=signup');

  const sections: ScrollGlobeSection[] = [
    {
      id: 'hero',
      badge: 'Overview',
      title: 'Project Milestones & Research,',
      subtitle: 'Unified in One Calm Workspace',
      description:
        'Coordinate project phases, curate shared research libraries, and give mentors clear visibility across every team—built with capacity-governed workspaces for students, researchers, and guides.',
      align: 'left',
      actions: [
        { label: 'Create Account', variant: 'primary', onClick: goSignUp },
        { label: 'Sign In', variant: 'secondary', onClick: goSignIn },
      ],
    },
    {
      id: 'mentorship',
      badge: 'Multi-Team Mentorship',
      title: 'Cross-Team Clarity',
      subtitle: 'For Project Guides & Mentors',
      description:
        'Supervise multiple teams from one overview dashboard. Spot overdue risks early, inspect Gantt timelines, burndown curves, and contribution heatmaps, and turn meeting minutes directly into assigned tasks.',
      align: 'center',
      features: [
        {
          title: 'Interactive Milestone & Burndown Charts',
          description:
            'Track planned vs. actual dates across phases alongside task breakdown donuts and 12-week activity heatmaps.',
          icon: <BarChart3 className="w-4 h-4" />,
        },
        {
          title: 'Meeting Minutes with Convert-to-Task',
          description:
            'Log mentor review feedback and turn any action suggestion into an assigned board task in a single click.',
          icon: <Users className="w-4 h-4" />,
        },
      ],
    },
    {
      id: 'research',
      badge: 'Research & AI Tools',
      title: 'Curate, Import & Speak',
      subtitle: 'Your Work Into Action',
      description:
        'Store papers, YouTube lectures, datasets, and articles in one structured repository. Capture research gaps only when reviewed, upload previous Excel/Word/PDF work, or speak tasks and deadlines naturally.',
      align: 'left',
      features: [
        {
          title: 'Generalized Resource Matrix & Citations',
          description:
            'Switch between Card and Matrix comparison views with one-click IEEE, APA, and BibTeX citation exports.',
          icon: <BookOpen className="w-4 h-4" />,
        },
        {
          title: 'Upload Previous Sheets & Documents',
          description:
            'Extract milestones, tasks, and references directly from .xlsx, .csv, .docx, and .pdf files before importing.',
          icon: <FileSpreadsheet className="w-4 h-4" />,
        },
        {
          title: 'Voice Project Assistant',
          description:
            'Speak tasks, due dates, assignees, or blockers naturally and confirm auto-structured updates on your board.',
          icon: <Mic className="w-4 h-4" />,
        },
      ],
    },
    {
      id: 'get-started',
      badge: 'Get Started',
      title: 'Ready to Launch',
      subtitle: 'Your Next Project Room?',
      description:
        'Create a workspace with exact member and guide seat caps, share dual capacity-locked invite links, and keep every milestone, check-in, and reference synchronized.',
      align: 'center',
      features: [
        {
          title: 'Strict Capacity-Locked Invite Links',
          description:
            'Atomic seat enforcement for Team Members and Project Guides, plus pause, regenerate, and admin password-reset controls.',
          icon: <ShieldCheck className="w-4 h-4" />,
        },
      ],
      actions: [
        { label: 'Create Free Account', variant: 'primary', onClick: goSignUp },
        { label: 'Sign In to Existing Account', variant: 'secondary', onClick: goSignIn },
      ],
    },
  ];

  return (
    <ScrollGlobe
      sections={sections}
      onSignIn={goSignIn}
      onSignUp={goSignUp}
      isExiting={isLeaving}
      transitionClassName={isLeaving ? 'animate-pageExit' : 'animate-pageEnter'}
    />
  );
}
