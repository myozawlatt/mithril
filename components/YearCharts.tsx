"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import BudgetStatus, { describeBudget } from "./BudgetStatus";
import { MAX_SLICES, OTHER } from "./LabelBar";
import { compareToBudget, formatPct } from "@/lib/budget";
import type { Label } from "@/lib/db";
import { currentMonth, formatCompact, formatMoney, formatNumber, monthLabel, type MonthKey } from "@/lib/format";
import { labelOrFallback } from "@/lib/labels";
import { MASK } from "@/lib/privacy";
import { niceScale, stackSeries, type LabelYear, type MonthSummary } from "@/lib/report";

export type ChartTab = "month" | "label" | "mix";

const TABS: { id: ChartTab; name: string }[] = [
  { id: "month", name: "Per month" },
  { id: "label", name: "Per label" },
  { id: "mix", name: "Label by month" },
];

const LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** Labels listed before "Show all". */
const LABEL_ROWS = 8;

const CAPTION = "text-xs font-medium uppercase tracking-[0.12em] text-muted";
/** A column's bar: 70% of its slot, 24px at most, so the rest of the slot stays air. */
const BAR = "w-[70%] max-w-6 transition-[height] duration-500 motion-reduce:transition-none";

type Slots = (MonthSummary | null)[];

type Props = {
  /** "YYYY" */
  year: string;
  /** The year's months, January first; `null` where the report has none. */
  slots: Slots;
  /** The year's spending per label, biggest first. */
  byLabel: LabelYear[];
  labels: Map<string, Label>;
  /** Mask every amount (the bars still show proportions, like the budget meters). */
  hidden: boolean;
  /** The month open in the tracker: selected first when it's in this year. */
  month: MonthKey;
  tab: ChartTab;
  onTab: (t: ChartTab) => void;
};

/**
 * The year as graphs, one per tab. Props only (no storage, no user), and drawn
 * with plain boxes: the tap or focus on a column is the tooltip, shown in the
 * readout above the plot.
 */
export default function YearCharts({ year, slots, byLabel, labels, hidden, month, tab, onTab }: Props) {
  // The pick belongs to a year: after a year step it falls back to the default.
  const [picked, setPicked] = useState<{ year: string; index: number } | null>(null);
  const selected = picked?.year === year && slots[picked.index] ? picked.index : defaultSlot(year, slots, month);
  const current = slots[selected];

  // One scale for both column graphs, so a month is the same height in each.
  const scale = niceScale(Math.max(0, ...slots.map((s) => Math.max(s?.spent ?? 0, s?.budget ?? 0))));
  const pct = (n: number) => `${(n / scale.max) * 100}%`;
  const amount = (n: number) => (hidden ? MASK : formatNumber(n));
  const plot = { slots, selected, ticks: scale.ticks, pct, hidden, onPick: (index: number) => setPicked({ year, index }) };

  return (
    <section aria-label={`${year} graphs`} className="glass rounded-[28px] p-5">
      <Tabs tab={tab} onTab={onTab} />
      <div role="tabpanel" id={`chart-panel-${tab}`} aria-labelledby={`chart-tab-${tab}`} className="mt-4">
        {tab === "label" ? (
          <PerLabel year={year} byLabel={byLabel} labels={labels} amount={amount} />
        ) : !current ? null : tab === "month" ? (
          <PerMonth current={current} plot={plot} amount={amount} />
        ) : (
          <LabelByMonth current={current} at={selected} byLabel={byLabel} labels={labels} plot={plot} amount={amount} />
        )}
      </div>
    </section>
  );
}

/** The tracker's month, else this month, else the latest month with spending. */
function defaultSlot(year: string, slots: Slots, month: MonthKey): number {
  for (const m of [month, currentMonth()]) {
    const i = Number(m.slice(5, 7)) - 1;
    if (m.startsWith(`${year}-`) && slots[i]) return i;
  }
  let latest = 0;
  for (let i = 0; i < slots.length; i++) if (slots[i]?.spent) latest = i;
  return latest;
}

function Tabs({ tab, onTab }: { tab: ChartTab; onTab: (t: ChartTab) => void }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next =
      e.key === "ArrowRight" ? (i + 1) % TABS.length
      : e.key === "ArrowLeft" ? (i + TABS.length - 1) % TABS.length
      : e.key === "Home" ? 0
      : e.key === "End" ? TABS.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    onTab(TABS[next].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    // The report body has no synthesized bold, so the selected tab is marked by its pill, not weight.
    <div role="tablist" aria-label="Graph" onKeyDown={onKeyDown} className="flex gap-1 rounded-2xl bg-accent-soft/60 p-1">
      {TABS.map((t) => {
        const selected = t.id === tab;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`chart-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`chart-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onTab(t.id)}
            className={`h-9 flex-auto rounded-xl px-2 text-[11px] font-semibold whitespace-nowrap outline-none transition focus-visible:ring-2 focus-visible:ring-violet-300 min-[360px]:text-xs ${
              selected ? "bg-white text-accent-ink shadow-sm" : "text-muted active:bg-white/60"
            }`}
          >
            {t.name}
          </button>
        );
      })}
    </div>
  );
}

type PlotProps = {
  slots: Slots;
  selected: number;
  ticks: number[];
  /** An amount as a height on the shared scale. */
  pct: (n: number) => string;
  hidden: boolean;
  onPick: (index: number) => void;
};

/**
 * Twelve month columns over hairline gridlines. A column is one button, as tall
 * as the plot, so the tap target is the slot and not the bar. Left/Right, Home
 * and End move between months.
 */
function Plot({
  slots,
  selected,
  ticks,
  pct,
  hidden,
  onPick,
  label,
  describe,
  mark,
}: PlotProps & {
  label: string;
  /** A column's screen-reader name. Must honour `hidden`. */
  describe: (m: MonthSummary) => string;
  /** What a column draws, stacked up from the baseline. */
  mark: (m: MonthSummary, index: number) => ReactNode;
}) {
  const top = ticks[ticks.length - 1];
  const tick = top < 10_000 ? formatNumber : formatCompact;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const live = slots.flatMap((m, i) => (m ? [i] : []));
    const at = live.indexOf(selected);
    const next =
      e.key === "ArrowRight" ? live[at + 1]
      : e.key === "ArrowLeft" ? live[at - 1]
      : e.key === "Home" ? live[0]
      : e.key === "End" ? live[live.length - 1]
      : undefined;
    if (next === undefined) return;
    e.preventDefault();
    onPick(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-slot="${next}"]`)?.focus();
  };

  return (
    <div className="mt-3 flex pt-2">
      {/* The gutter stays when amounts are hidden, so the plot doesn't jump; only its numbers go. */}
      <div className="relative h-36 w-8 shrink-0" aria-hidden>
        {!hidden &&
          ticks.map((t) => (
            <span key={t} className="absolute right-1.5 translate-y-1/2 text-[11px] leading-none text-muted tabular-nums" style={{ bottom: pct(t) }}>
              {tick(t)}
            </span>
          ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute inset-x-0 border-t border-violet-200/80" style={{ bottom: pct(t) }} />
          ))}
        </div>
        <div role="group" aria-label={label} onKeyDown={onKeyDown} className="relative grid grid-cols-12">
          {slots.map((m, i) =>
            m ? (
              <button
                key={i}
                type="button"
                data-slot={i}
                aria-label={describe(m)}
                aria-pressed={i === selected}
                tabIndex={i === selected ? 0 : -1}
                onClick={() => onPick(i)}
                onFocus={() => onPick(i)}
                onPointerEnter={(e) => e.pointerType === "mouse" && onPick(i)}
                className={`flex flex-col items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  i === selected ? "bg-violet-200/60" : ""
                }`}
              >
                <span className="relative flex h-36 w-full flex-col items-center justify-end gap-0.5">{mark(m, i)}</span>
                <span className={`h-5 text-[11px] leading-5 ${i === selected ? "text-accent-ink" : "text-muted"}`} aria-hidden>
                  {LETTERS[i]}
                </span>
              </button>
            ) : (
              // A month outside the report (before the first expense, or still to come).
              <span key={i} className="flex flex-col items-center" aria-hidden>
                <span className="h-36" />
                <span className="h-5 text-[11px] leading-5 text-muted">{LETTERS[i]}</span>
              </span>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/** Spent per month against that month's budget. */
function PerMonth({ current, plot, amount }: { current: MonthSummary; plot: PlotProps; amount: (n: number) => string }) {
  const { slots, pct, hidden } = plot;
  const hasBudget = slots.some((s) => s && s.budget !== null);
  const result = compareToBudget(current.spent, current.budget);

  return (
    <>
      <p className={CAPTION}>{monthLabel(current.month)} · MMK</p>
      <p className="mt-1 flex items-baseline justify-between gap-3">
        <span className="fake-bold text-xl font-semibold tabular-nums" aria-label={hidden ? "Spent amount hidden" : undefined}>
          {amount(current.spent)}
        </span>
        {current.budget !== null && (
          <span className="truncate text-[13px] text-muted">
            Budget{" "}
            <span className="text-ink tabular-nums" aria-label={hidden ? "hidden" : undefined}>
              {amount(current.budget)}
            </span>
          </span>
        )}
      </p>
      <div className="mt-1 flex min-h-5">
        <BudgetStatus result={result} inProgress={current.month === currentMonth()} hidden={hidden} />
      </div>

      <Plot
        {...plot}
        label="Spending per month"
        describe={(m) => `${monthLabel(m.month)}: ${describeBudget(compareToBudget(m.spent, m.budget), m.spent, hidden)}`}
        mark={(m) => (
          <>
            {m.spent > 0 && (
              <span
                className={`${BAR} rounded-t ${m.budget !== null && m.spent > m.budget ? "bg-rose-500" : "bg-violet-500"}`}
                style={{ height: pct(m.spent), minHeight: 2 }}
              />
            )}
            {m.budget !== null && (
              // The budget, as a tick across the slot; its light edge keeps it readable over the bar.
              <span
                className="absolute inset-x-0.5 h-0.5 translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_1px_rgb(255_255_255/0.85)]"
                style={{ bottom: pct(m.budget) }}
              />
            )}
          </>
        )}
      />

      {hasBudget && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-8 text-xs text-muted">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-violet-500" aria-hidden />
            Spent
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-rose-500" aria-hidden />
            Over budget
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-ink" aria-hidden />
            Budget
          </li>
        </ul>
      )}
    </>
  );
}

/** Every label of the year as a ranked bar. Bars compare labels; the percentage is the share of the year. */
function PerLabel({
  year,
  byLabel,
  labels,
  amount,
}: {
  year: string;
  byLabel: LabelYear[];
  labels: Map<string, Label>;
  amount: (n: number) => string;
}) {
  const [all, setAll] = useState(false);
  const total = byLabel.reduce((sum, l) => sum + l.amount, 0);
  const largest = byLabel[0]?.amount ?? 0;
  const rows = all ? byLabel : byLabel.slice(0, LABEL_ROWS);

  return (
    <>
      <p className={CAPTION}>Labels in {year} · MMK</p>
      <ol className="mt-3 flex flex-col gap-3">
        {rows.map((l) => {
          const { name, color } = labelOrFallback(labels, l.labelId);
          return (
            <li key={l.labelId}>
              <div className="flex items-baseline gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{amount(l.amount)}</span>
                <span className="w-9 shrink-0 text-right text-xs text-muted tabular-nums">{total ? formatPct(l.amount / total) : "—"}</span>
              </div>
              {/* The name beside it carries identity; several label colours are too light or too alike to. */}
              <div
                className="mt-1.5 h-2 rounded-r transition-[width] duration-500 motion-reduce:transition-none"
                style={{ width: `${largest ? (l.amount / largest) * 100 : 0}%`, minWidth: 6, background: color }}
              />
            </li>
          );
        })}
      </ol>
      {byLabel.length > LABEL_ROWS && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
          className="mt-3 h-10 w-full rounded-xl text-sm font-semibold text-accent-ink active:bg-white/60"
        >
          {all ? "Show fewer" : `Show all ${byLabel.length}`}
        </button>
      )}
    </>
  );
}

/** Each month's spending split by label: the year's top labels, the rest as "Other". */
function LabelByMonth({
  current,
  at,
  byLabel,
  labels,
  plot,
  amount,
}: {
  current: MonthSummary;
  /** The selected month's slot. */
  at: number;
  byLabel: LabelYear[];
  labels: Map<string, Label>;
  plot: PlotProps;
  amount: (n: number) => string;
}) {
  const { pct, hidden } = plot;
  // The same labels, in the same order, as the year card's bar: biggest first, "Other" last.
  const series = stackSeries(byLabel, MAX_SLICES).map((s) => {
    const { name, color } = s.labelId === null ? OTHER : labelOrFallback(labels, s.labelId);
    return { key: s.labelId ?? "__other", months: s.months, name, color };
  });
  // Drawn top-down, so the biggest label ends up on the baseline.
  const topDown = [...series].reverse();

  return (
    <>
      <p className={CAPTION}>{monthLabel(current.month)} · MMK</p>
      <p className="mt-1">
        <span className="fake-bold text-xl font-semibold tabular-nums" aria-label={hidden ? "Spent amount hidden" : undefined}>
          {amount(current.spent)}
        </span>
      </p>

      <Plot
        {...plot}
        label="Spending per month, by label"
        describe={(m) => `${monthLabel(m.month)}: ${hidden ? "spent amount hidden" : `spent ${formatMoney(m.spent)}`}`}
        mark={(_, i) => {
          const parts = topDown.filter((s) => s.months[i] > 0);
          // Surface gaps, not borders, separate the segments; only the top one is rounded.
          return parts.map((s, n) => (
            <span
              key={s.key}
              className={`${BAR} ${n === 0 ? "rounded-t" : ""}`}
              style={{ height: pct(s.months[i]), minHeight: 2, background: s.color }}
            />
          ));
        }}
      />

      {/* Legend and readout in one: the list never changes length, only its amounts. */}
      <ul className="mt-3 flex flex-col gap-1.5" aria-label={`${monthLabel(current.month)} by label`}>
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium text-ink">{s.name}</span>
            <span className="shrink-0 tabular-nums" aria-label={hidden && s.months[at] ? "hidden" : undefined}>
              {s.months[at] ? amount(s.months[at]) : "—"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
