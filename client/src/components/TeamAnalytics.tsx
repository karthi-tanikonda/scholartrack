import { useState } from 'react';
import type { TeamAnalytics as TeamAnalyticsData } from '../types';
import { ApprovalBadge, WorkStatusBadge } from './Badge';

interface TeamAnalyticsProps {
  analytics: TeamAnalyticsData;
}

export function TeamAnalytics({ analytics }: TeamAnalyticsProps) {
  const [hoveredGantt, setHoveredGantt] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [hoveredMember, setHoveredMember] = useState<number | null>(null);
  const [hoveredHeat, setHoveredHeat] = useState<{ date: string; count: number } | null>(null);
  const [hoveredBurnIdx, setHoveredBurnIdx] = useState<number | null>(null);

  // --- 1. Gantt Calculations ---
  const ganttDates = [
    ...analytics.gantt.map((g) => g.planned_start.slice(0, 10)),
    ...analytics.gantt.map((g) => g.planned_end.slice(0, 10)),
    ...analytics.gantt.filter((g) => g.actual_end).map((g) => g.actual_end!.slice(0, 10)),
    analytics.team.deadline.slice(0, 10),
  ].filter(Boolean);

  ganttDates.sort();
  const minDateStr = ganttDates[0] || new Date().toISOString().slice(0, 10);
  const maxDateStr = ganttDates[ganttDates.length - 1] || minDateStr;
  const minMs = new Date(minDateStr + 'T00:00:00Z').getTime();
  const maxMs = Math.max(new Date(maxDateStr + 'T00:00:00Z').getTime(), minMs + 7 * 86400000);
  const spanMs = maxMs - minMs;

  const toPct = (dateStr: string) => {
    const ms = new Date(dateStr.slice(0, 10) + 'T00:00:00Z').getTime();
    return Math.max(0, Math.min(100, ((ms - minMs) / spanMs) * 100));
  };

  const deadlinePct = toPct(analytics.team.deadline);

  // --- 2. Donut Calculations ---
  const donutTotal = analytics.donut.total;
  const activeSegments = analytics.donut.segments.filter((s) => s.count > 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  // --- 3. Member Bar Max ---
  const maxMemberVal = Math.max(
    1,
    ...analytics.memberContributions.map((m) => Math.max(m.tasks_completed, m.papers_reviewed, 1))
  );

  // --- 4. Heatmap Weeks (12 columns x 7 rows) ---
  const weeks: Array<Array<{ date: string; count: number }>> = [];
  for (let w = 0; w < 12; w++) {
    weeks.push(analytics.heatmap.slice(w * 7, w * 7 + 7));
  }

  const heatColor = (count: number) => {
    if (count === 0) return '#FAF8F3';
    if (count === 1) return '#DCE8F5';
    if (count <= 3) return '#9AC0E2';
    return '#4A7BA7';
  };

  // --- 5. Burndown SVG Coordinates ---
  const burnPoints = analytics.burndown.points;
  const burnW = 540;
  const burnH = 210;
  const padL = 36;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const maxTasks = Math.max(1, analytics.burndown.total_tasks);

  const bx = (idx: number) =>
    padL + ((burnW - padL - padR) * idx) / Math.max(1, burnPoints.length - 1);
  const by = (val: number) =>
    padT + (burnH - padT - padB) * (1 - val / maxTasks);

  const idealPath = burnPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${bx(i).toFixed(1)} ${by(pt.ideal).toFixed(1)}`)
    .join(' ');

  const actualFiltered = burnPoints
    .map((pt, i) => ({ pt, i }))
    .filter((item) => item.pt.actual !== null);

  const actualPath = actualFiltered
    .map(
      ({ pt, i }, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${bx(i).toFixed(1)} ${by(pt.actual as number).toFixed(1)}`
    )
    .join(' ');

  return (
    <div className="space-y-6">
      {/* 1. Milestone Gantt / Timeline Chart */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#1F2937]">
              Milestone Gantt &amp; Timeline Chart
            </h3>
            <p className="text-sm text-[#5F6670]">
              Planned phase windows vs. actual completion progress against submission deadline (
              {analytics.team.deadline.slice(0, 10)})
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#5F6670]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#DCE8F5] border border-[#4A7BA7] rounded-[2px]" /> Planned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 bg-[#4A7BA7] rounded-[2px]" /> Actual Progress
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-0.5 h-3.5 bg-[#A65347]" /> Deadline
            </span>
          </div>
        </div>

        {analytics.gantt.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#5F6670]">
            Add project milestones to render the Gantt timeline.
          </div>
        ) : (
          <div className="relative space-y-3 pt-2">
            <div className="flex justify-between text-[11px] text-[#5F6670] px-1">
              <span>{minDateStr}</span>
              <span>Target Deadline: {analytics.team.deadline.slice(0, 10)}</span>
              <span>{maxDateStr}</span>
            </div>

            <div className="space-y-3 relative">
              {analytics.gantt.map((m) => {
                const leftPct = toPct(m.planned_start);
                const rightPct = Math.max(leftPct + 3, toPct(m.planned_end));
                const widthPct = Math.min(100 - leftPct, rightPct - leftPct);
                const isHovered = hoveredGantt === m.id;

                return (
                  <div
                    key={m.id}
                    onMouseEnter={() => setHoveredGantt(m.id)}
                    onMouseLeave={() => setHoveredGantt(null)}
                    className="relative grid grid-cols-1 md:grid-cols-12 gap-3 items-center p-2 rounded-[4px] hover:bg-[#FAF8F3] ui-transition"
                  >
                    <div className="md:col-span-4 space-y-1">
                      <div className="text-xs font-semibold text-[#1F2937] truncate">{m.title}</div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <WorkStatusBadge status={m.status} />
                        <ApprovalBadge status={m.approval_status} />
                      </div>
                    </div>

                    <div className="md:col-span-8 relative h-8 bg-[#FAF8F3] border border-[#E4DFD5] rounded-[4px]">
                      {/* Deadline marker */}
                      <div
                        style={{ left: `${deadlinePct}%` }}
                        className="absolute top-0 bottom-0 w-0.5 bg-[#A65347]/70 z-10"
                      />
                      {/* Planned Bar */}
                      <div
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className="absolute top-1.5 bottom-1.5 bg-[#DCE8F5] border border-[#4A7BA7] rounded-[3px] overflow-hidden"
                      >
                        <div
                          style={{
                            width: `${m.progress_pct}%`,
                            backgroundColor: m.status === 'Completed' ? '#5E8B7E' : '#4A7BA7',
                          }}
                          className="h-full ui-transition"
                        />
                      </div>

                      {isHovered && (
                        <div className="absolute -top-14 left-4 z-20 px-3 py-1.5 bg-[#FFFFFF] border border-[#E4DFD5] rounded-[4px] text-[11px] text-[#1F2937] whitespace-nowrap ui-transition">
                          <strong>{m.title}</strong> · Planned {m.planned_start.slice(0, 10)} →{' '}
                          {m.planned_end.slice(0, 10)} ·{' '}
                          {m.actual_end
                            ? `Actual End: ${m.actual_end.slice(0, 10)}`
                            : `${m.task_completed}/${m.task_total} tasks (${m.progress_pct}%)`}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Row 2: Task Breakdown Donut + Burndown Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Task Breakdown Donut Chart */}
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
          <div>
            <h3 className="text-lg font-semibold text-[#1F2937]">Task Breakdown Donut</h3>
            <p className="text-sm text-[#5F6670]">
              Distribution across Completed, In Progress, Pending, Overdue, and Blocked tasks
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
            <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="#EFECE4"
                  strokeWidth="18"
                />
                {(() => {
                  let offset = 0;
                  return activeSegments.map((seg) => {
                    const segLen = (seg.count / Math.max(1, donutTotal)) * circumference;
                    const dashArray = `${segLen} ${circumference - segLen}`;
                    const dashOffset = -offset;
                    offset += segLen;
                    const active = hoveredSlice === seg.key;

                    return (
                      <circle
                        key={seg.key}
                        cx="72"
                        cy="72"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={active ? 22 : 18}
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                        className="cursor-pointer ui-transition"
                        onMouseEnter={() => setHoveredSlice(seg.key)}
                        onMouseLeave={() => setHoveredSlice(null)}
                      />
                    );
                  });
                })()}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                {hoveredSlice ? (
                  <>
                    <span className="text-xl font-semibold text-[#1F2937]">
                      {
                        analytics.donut.segments.find((s) => s.key === hoveredSlice)?.count ?? 0
                      }
                    </span>
                    <span className="text-[11px] text-[#5F6670]">{hoveredSlice}</span>
                  </>
                ) : (
                  <>
                    <span className="text-2xl font-semibold text-[#1F2937]">{donutTotal}</span>
                    <span className="text-[11px] text-[#5F6670]">Total Tasks</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 w-full space-y-2">
              {analytics.donut.segments.map((seg) => {
                const pct = donutTotal > 0 ? Math.round((seg.count / donutTotal) * 100) : 0;
                return (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredSlice(seg.key)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    className={`flex items-center justify-between px-3 py-1.5 rounded-[4px] border text-xs ui-transition ${
                      hoveredSlice === seg.key
                        ? 'bg-[#FAF8F3] border-[#4A7BA7]'
                        : 'bg-[#FCFBF8] border-[#E4DFD5]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-[2px]"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="font-medium text-[#1F2937]">{seg.label}</span>
                    </div>
                    <span className="text-[#5F6670]">
                      <strong className="text-[#1F2937]">{seg.count}</strong> ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. Burndown Chart */}
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">Project Burndown Chart</h3>
              <p className="text-sm text-[#5F6670]">
                Remaining tasks tracked against target deadline ({analytics.burndown.deadline})
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#5F6670]">
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-2 border-dashed border-[#8A94A0]" /> Ideal
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-2 border-[#4A7BA7]" /> Actual
              </span>
            </div>
          </div>

          <div className="relative">
            <svg viewBox={`0 0 ${burnW} ${burnH}`} className="w-full h-52 overflow-visible">
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const y = padT + (burnH - padT - padB) * (1 - frac);
                const labelVal = Math.round(maxTasks * frac);
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={burnW - padR}
                      y2={y}
                      stroke="#E4DFD5"
                      strokeWidth="1"
                    />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#5F6670">
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {/* Ideal line */}
              <path
                d={idealPath}
                fill="none"
                stroke="#8A94A0"
                strokeWidth="2"
                strokeDasharray="5 4"
              />

              {/* Actual line */}
              {actualPath && (
                <path d={actualPath} fill="none" stroke="#4A7BA7" strokeWidth="2.5" />
              )}

              {/* Interactive checkpoints */}
              {burnPoints.map((pt, i) => (
                <g key={pt.date}>
                  {pt.actual !== null && (
                    <circle
                      cx={bx(i)}
                      cy={by(pt.actual)}
                      r={hoveredBurnIdx === i ? 5.5 : 3.5}
                      fill="#4A7BA7"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                      className="cursor-pointer ui-transition"
                      onMouseEnter={() => setHoveredBurnIdx(i)}
                      onMouseLeave={() => setHoveredBurnIdx(null)}
                    />
                  )}
                  {(i === 0 || i === burnPoints.length - 1 || i === Math.floor(burnPoints.length / 2)) && (
                    <text
                      x={bx(i)}
                      y={burnH - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#5F6670"
                    >
                      {pt.date.slice(5)}
                    </text>
                  )}
                </g>
              ))}
            </svg>

            {hoveredBurnIdx !== null && burnPoints[hoveredBurnIdx] && (
              <div className="mt-1 px-3 py-1.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-[4px] text-xs text-[#1F2937] flex justify-between">
                <span>Date: {burnPoints[hoveredBurnIdx].date}</span>
                <span>
                  Ideal: <strong>{burnPoints[hoveredBurnIdx].ideal}</strong> · Actual Remaining:{' '}
                  <strong>{burnPoints[hoveredBurnIdx].actual ?? '—'}</strong>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Member Contribution Bar Chart & Activity Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Member Contribution Bar Chart
              </h3>
              <p className="text-sm text-[#5F6670]">
                Tasks completed and research papers reviewed per team member
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#5F6670]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#4A7BA7] rounded-[2px]" /> Tasks Done
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#5E8B7E] rounded-[2px]" /> Papers Reviewed
              </span>
            </div>
          </div>

          {analytics.memberContributions.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#5F6670]">
              No Team Members enrolled yet.
            </div>
          ) : (
            <div className="space-y-3">
              {analytics.memberContributions.map((m) => (
                <div
                  key={m.user_id}
                  onMouseEnter={() => setHoveredMember(m.user_id)}
                  onMouseLeave={() => setHoveredMember(null)}
                  className={`p-2.5 rounded-[4px] border ui-transition ${
                    hoveredMember === m.user_id
                      ? 'bg-[#FAF8F3] border-[#4A7BA7]'
                      : 'bg-[#FCFBF8] border-[#E4DFD5]'
                  }`}
                >
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#1F2937]">{m.name}</span>
                    <span className="text-[#5F6670]">
                      {m.tasks_completed}/{m.tasks_assigned} tasks · {m.papers_reviewed} reviewed ·{' '}
                      {m.checkins_logged} check-ins
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-2.5 bg-[#EFECE4] rounded-[2px] overflow-hidden">
                      <div
                        style={{ width: `${(m.tasks_completed / maxMemberVal) * 100}%` }}
                        className="h-full bg-[#4A7BA7] ui-transition"
                      />
                    </div>
                    <div className="h-2.5 bg-[#EFECE4] rounded-[2px] overflow-hidden">
                      <div
                        style={{ width: `${(m.papers_reviewed / maxMemberVal) * 100}%` }}
                        className="h-full bg-[#5E8B7E] ui-transition"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 12-Week Activity Consistency Heatmap */}
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">
                12-Week Contribution Heatmap
              </h3>
              <p className="text-sm text-[#5F6670]">
                Daily team activity consistency across commits, tasks, papers, and check-ins
              </p>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-[#5F6670]">
              <span>Less</span>
              {[0, 1, 2, 4].map((v) => (
                <span
                  key={v}
                  className="w-3 h-3 border border-[#E4DFD5] rounded-[2px]"
                  style={{ backgroundColor: heatColor(v) }}
                />
              ))}
              <span>More</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-grid grid-flow-col gap-1.5">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                  {week.map((day) => (
                    <div
                      key={day.date}
                      onMouseEnter={() => setHoveredHeat(day)}
                      onMouseLeave={() => setHoveredHeat(null)}
                      style={{ backgroundColor: heatColor(day.count) }}
                      className="w-5 h-5 border border-[#E4DFD5] rounded-[3px] cursor-pointer hover:border-[#4A7BA7] ui-transition"
                      title={`${day.date}: ${day.count} activities`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="h-7 flex items-center text-xs text-[#5F6670]">
            {hoveredHeat ? (
              <span className="px-2.5 py-1 bg-[#FAF8F3] border border-[#E4DFD5] rounded-[4px] text-[#1F2937]">
                <strong>{hoveredHeat.date}</strong>: {hoveredHeat.count}{' '}
                {hoveredHeat.count === 1 ? 'activity' : 'activities'} recorded
              </span>
            ) : (
              <span>Hover any cell to inspect daily activity count.</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
