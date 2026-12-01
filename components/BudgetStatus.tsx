import { formatPct, type BudgetResult } from "@/lib/budget";
import { formatMoney } from "@/lib/format";
import { MASK } from "@/lib/privacy";

/**
 * Over or under a budget, in words. Status colour always rides with an arrow
 * and words, never colour alone. Spans only, so it can sit inside a button.
 */
export default function BudgetStatus({ result, inProgress, hidden }: { result: BudgetResult; inProgress: boolean; hidden: boolean }) {
  if (result.kind === "none") return <span className="text-sm text-muted">No budget set</span>;
  if (result.kind === "even") return <span className="text-sm font-semibold text-ink">Exactly on budget</span>;

  const over = result.kind === "over";
  return (
    <span
      className={`flex w-full items-baseline justify-between gap-2 text-sm font-semibold ${
        over ? "text-rose-800" : "text-emerald-800"
      }`}
    >
      <span>
        {over ? "▲ Over" : "▼ Under"} by {hidden ? `MMK ${MASK}` : formatMoney(result.amount)}
        {inProgress && !over && <span className="font-medium text-muted"> so far</span>}
      </span>
      <span className="tabular-nums">{formatPct(result.pct)}</span>
    </span>
  );
}

/** The same, as one sentence for a screen reader. */
export function describeBudget(result: BudgetResult, spent: number, hidden: boolean): string {
  const spentText = hidden ? "spent amount hidden" : `spent ${formatMoney(spent)}`;
  if (result.kind === "none") return `${spentText}, no budget`;
  if (result.kind === "even") return `${spentText}, exactly on budget`;
  const gap = hidden ? "" : ` by ${formatMoney(result.amount)}`;
  return `${spentText}, ${result.kind} budget${gap} (${formatPct(result.pct)})`;
}
