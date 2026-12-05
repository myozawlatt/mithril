"use client";

import { useState } from "react";
import Sheet from "./Sheet";
import type { Expense } from "@/lib/db";
import { dayLabel, formatMoney } from "@/lib/format";
import { labelInitials, labelOrFallback } from "@/lib/labels";
import { RECENTLY_DELETED_DAYS, restoreExpense, useLabels, useRecentlyDeleted } from "@/lib/repo";

type Props = { open: boolean; onClose: () => void };

/** Expenses deleted lately, to put back. Opened from the Account menu. */
export default function DeletedSheet({ open, onClose }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title="Recently deleted">
      {open && <DeletedList onDone={onClose} />}
    </Sheet>
  );
}

function DeletedList({ onDone }: { onDone: () => void }) {
  const deleted = useRecentlyDeleted();
  const labels = useLabels();
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function restore(e: Expense) {
    setRestoring(e.id);
    setError(null);
    try {
      await restoreExpense(e.id);
    } catch {
      setError("Couldn’t restore. Try again.");
    } finally {
      setRestoring(null);
    }
  }

  if (!deleted || !labels) return <div className="h-32 animate-pulse rounded-2xl bg-accent-soft/60" />;

  return (
    <div className="flex flex-col gap-4">
      {deleted.length === 0 ? (
        <p className="rounded-2xl bg-accent-soft/60 p-4 text-center text-sm text-muted">
          Nothing deleted in the last {RECENTLY_DELETED_DAYS} days.
        </p>
      ) : (
        <ul className="-mx-1 flex max-h-[55vh] flex-col gap-2 overflow-y-auto px-1 py-1">
          {deleted.map((e) => {
            const l = labelOrFallback(labels.byId, e.labelId);
            return (
              <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-accent-soft/60 py-1 pr-1 pl-3">
                {/* Colour lives in the tint; the initials stay ink so they always read. */}
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-2xl text-[13px] font-bold text-ink"
                  style={{ background: `${l.color}38` }}
                  aria-hidden
                >
                  {labelInitials(l.name)}
                </span>
                <span className="min-w-0 flex-1 py-2">
                  <span className="block text-[15px] font-medium wrap-break-word text-ink">{l.name}</span>
                  <span className="block text-xs wrap-break-word text-muted">
                    {e.note ? `${e.note} · ` : ""}
                    {dayLabel(e.date)}
                  </span>
                  <span className="block text-[13px] font-semibold tabular-nums text-ink">{formatMoney(e.amount)}</span>
                </span>
                <button
                  type="button"
                  disabled={restoring === e.id}
                  onClick={() => restore(e)}
                  aria-label={`Restore ${e.note || l.name}`}
                  className="h-11 shrink-0 rounded-full px-4 text-sm font-semibold text-accent-ink transition active:bg-white/70 disabled:opacity-50"
                >
                  Restore
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p role="alert" className="px-1 text-center text-sm font-medium text-rose-700">
          {error}
        </p>
      )}

      <p className="px-1 text-center text-xs text-muted">
        Deleted expenses are kept here for {RECENTLY_DELETED_DAYS} days.
      </p>

      <button
        type="button"
        onClick={onDone}
        className="h-12 w-full rounded-2xl text-sm font-semibold text-muted transition active:bg-accent-soft"
      >
        Done
      </button>
    </div>
  );
}
