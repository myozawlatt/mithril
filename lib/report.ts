import type { Expense } from "./db";
import { monthOf, type MonthKey } from "./format";

/**
 * Pure shaping for the search results and the Summary's graphs: no storage, no
 * React, so it runs in Node. `lib/repo.ts` feeds it opened rows.
 */

export type LabelAmount = { labelId: string; amount: number };

export type MonthSummary = {
  month: MonthKey;
  spent: number;
  count: number;
  /** Sum of the month's budget lines; null when it has none. */
  budget: number | null;
  /** The month's spending per label, biggest first. */
  byLabel: LabelAmount[];
};

export type SearchMonth = {
  month: MonthKey;
  /** Every match in the month, shown or not. */
  count: number;
  total: number;
  /** The rows to show, newest first. */
  expenses: Expense[];
};

export type SearchResult = {
  /** Every match, shown or not. */
  count: number;
  total: number;
  /** Rows across `months`; less than `count` when the list was cut. */
  shown: number;
  /** Months with rows to show, newest first. */
  months: SearchMonth[];
};

export const NO_RESULTS: SearchResult = { count: 0, total: 0, shown: 0, months: [] };

/**
 * Group matches (newest first) by month. Counts and sums cover every match;
 * only about `limit` rows are kept to show. The cut never splits a day, so a
 * day's header always sums the whole day.
 */
export function summariseSearch(matches: Expense[], limit: number): SearchResult {
  let shown = Math.min(limit, matches.length);
  while (shown > 0 && shown < matches.length && matches[shown].date === matches[shown - 1].date) shown++;

  const months: SearchMonth[] = [];
  let total = 0;
  matches.forEach((e, i) => {
    total += e.amount;
    const month = monthOf(e.date);
    let last = months[months.length - 1];
    if (last?.month !== month) {
      // A month wholly past the cut isn't listed; it still counts in the total.
      if (i >= shown) return;
      last = { month, count: 0, total: 0, expenses: [] };
      months.push(last);
    }
    last.count += 1;
    last.total += e.amount;
    if (i < shown) last.expenses.push(e);
  });
  return { count: matches.length, total, shown, months };
}

/** A year's months as 12 slots, January first; `null` where the report has no month. */
export function yearSlots(months: MonthSummary[]): (MonthSummary | null)[] {
  const slots = new Array<MonthSummary | null>(12).fill(null);
  for (const m of months) slots[Number(m.month.slice(5, 7)) - 1] = m;
  return slots;
}

export type LabelYear = LabelAmount & {
  /** The label's spending per month, January first. */
  months: number[];
};

/** A year's spending per label, biggest first (ties by id, so the order is stable). */
export function yearByLabel(months: MonthSummary[]): LabelYear[] {
  const byLabel = new Map<string, LabelYear>();
  for (const m of months) {
    const slot = Number(m.month.slice(5, 7)) - 1;
    for (const { labelId, amount } of m.byLabel) {
      let row = byLabel.get(labelId);
      if (!row) byLabel.set(labelId, (row = { labelId, amount: 0, months: new Array<number>(12).fill(0) }));
      row.amount += amount;
      row.months[slot] += amount;
    }
  }
  return [...byLabel.values()].sort((a, b) => b.amount - a.amount || (a.labelId < b.labelId ? -1 : 1));
}

export type StackSeries = {
  /** `null` for the labels past `top`, folded together. */
  labelId: string | null;
  amount: number;
  months: number[];
};

/** The `top` biggest labels, then everything else folded into one last series. */
export function stackSeries(byLabel: LabelYear[], top: number): StackSeries[] {
  const series: StackSeries[] = byLabel.slice(0, top);
  const rest = byLabel.slice(top);
  if (!rest.length) return series;
  const other: StackSeries = { labelId: null, amount: 0, months: new Array<number>(12).fill(0) };
  for (const r of rest) {
    other.amount += r.amount;
    r.months.forEach((n, i) => (other.months[i] += n));
  }
  return [...series, other];
}

/**
 * A y-axis that ends on a round number at or above `max`: steps of 1, 2 or 5
 * times a power of ten, four at most. (Never 2.5: a compact label would round
 * 1,250,000 to "1.3M".)
 */
export function niceScale(max: number): { max: number; ticks: number[] } {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] };
  let pow = 1;
  while (pow * 10 <= max) pow *= 10;
  const step = [pow / 10, pow / 5, pow / 2, pow, pow * 2, pow * 5]
    .filter((s) => s >= 1 && Number.isInteger(s))
    .find((s) => Math.ceil(max / s) <= 4)!;
  const count = Math.ceil(max / step);
  return { max: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}
