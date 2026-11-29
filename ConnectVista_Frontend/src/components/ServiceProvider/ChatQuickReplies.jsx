import { memo, useCallback, useState } from "react";
import { Plus, X, Zap } from "lucide-react";
import { cx } from "../ui";

const STORAGE_KEY = "cv_chat_quick_replies";
const MAX_CUSTOM = 8;

const DEFAULT_REPLIES = [
  "On my way",
  "Can you share the location?",
  "Estimated arrival 30 min",
  "I have reached the location",
  "Work completed, thank you",
];

function loadCustom() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string").slice(0, MAX_CUSTOM) : [];
  } catch {
    return [];
  }
}

function saveCustom(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: templates last for this session only */
  }
}

/**
 * Chip row of quick-reply templates for providers.
 * Clicking a chip calls onPick(text) so the provider can edit before sending.
 */
function ChatQuickReplies({ onPick, disabled }) {
  const [custom, setCustom] = useState(loadCustom);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const add = useCallback(() => {
    const text = draft.trim().slice(0, 200);
    if (!text) return;
    setCustom((prev) => {
      if (prev.includes(text) || DEFAULT_REPLIES.includes(text) || prev.length >= MAX_CUSTOM) return prev;
      const next = [...prev, text];
      saveCustom(next);
      return next;
    });
    setDraft("");
    setAdding(false);
  }, [draft]);

  const remove = useCallback((text) => {
    setCustom((prev) => {
      const next = prev.filter((t) => t !== text);
      saveCustom(next);
      return next;
    });
  }, []);

  const chip =
    "inline-flex min-h-9 items-center rounded-full border border-line-strong bg-surface px-3 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-55 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

  return (
    <div className="border-t border-line px-3 pt-2.5 sm:px-4">
      <div className="flex items-center gap-2">
        <Zap size={14} className="shrink-0 text-ink-3" aria-hidden="true" />
        <p id="qr-label" className="text-xs font-medium text-ink-3">Quick replies</p>
      </div>
      <ul aria-labelledby="qr-label" className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
        {DEFAULT_REPLIES.map((t) => (
          <li key={t} className="shrink-0">
            <button type="button" className={chip} disabled={disabled} onClick={() => onPick(t)}>{t}</button>
          </li>
        ))}
        {custom.map((t) => (
          <li key={t} className="flex shrink-0 items-center">
            <button type="button" className={cx(chip, "rounded-r-none border-r-0")} disabled={disabled} onClick={() => onPick(t)}>{t}</button>
            <button
              type="button"
              onClick={() => remove(t)}
              aria-label={`Remove template: ${t}`}
              className="grid min-h-9 w-8 cursor-pointer place-items-center rounded-r-full border border-line-strong bg-surface text-ink-3 hover:bg-surface-2 hover:text-danger focus-visible:outline-2 focus-visible:outline-brand"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
        {custom.length < MAX_CUSTOM && !adding && (
          <li className="shrink-0">
            <button type="button" className={cx(chip, "gap-1 border-dashed")} onClick={() => setAdding(true)}>
              <Plus size={14} aria-hidden="true" /> Add template
            </button>
          </li>
        )}
      </ul>
      {adding && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={200}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (setAdding(false), setDraft(""))}
            aria-label="New quick reply text"
            placeholder="Write a reusable reply"
            className="h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
          />
          <button type="submit" disabled={!draft.trim()} className="h-10 cursor-pointer rounded-control bg-brand-solid px-4 text-sm font-semibold text-on-brand disabled:opacity-55">Save</button>
          <button type="button" onClick={() => { setAdding(false); setDraft(""); }} className="h-10 cursor-pointer rounded-control px-3 text-sm text-ink-2 hover:bg-surface-2">Cancel</button>
        </form>
      )}
    </div>
  );
}

export default memo(ChatQuickReplies);
