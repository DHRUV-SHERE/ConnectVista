import { memo, useEffect, useState } from "react";
import {
  Check,
  CheckCircle,
  Clock,
  Eye,
  FileText,
  RefreshCw,
  Trash2,
  Upload,
  X,
  XCircle,
  AlertCircle,
} from "lucide-react";
import { Badge, cx } from "../ui";

const statusTone = { approved: "success", rejected: "danger", pending: "warning" };
const statusLabel = { approved: "Approved", rejected: "Rejected", pending: "Under review" };

const formatDate = (d) => {
  if (!d) return "";
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

const isImageUrl = (url = "") => /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);

/**
 * VerificationTracker - timeline derived from the /verification/status payload.
 * status: not-submitted | pending | approved | rejected
 */
export function VerificationTracker({ status = "not-submitted", submittedAt, reviewedAt, rejectionReason }) {
  const submitted = status !== "not-submitted";
  const finished = status === "approved" || status === "rejected";
  const rejected = status === "rejected";

  const steps = [
    {
      key: "submitted",
      title: "Documents submitted",
      text: submitted ? (submittedAt ? `Submitted on ${formatDate(submittedAt)}` : "We have received your documents") : "Upload the required documents below",
      state: submitted ? "done" : "current",
    },
    {
      key: "review",
      title: "Under review",
      text: finished ? "Review completed" : submitted ? "Our team is checking your documents, usually within 24-48 hours" : "Starts after you submit",
      state: finished ? "done" : submitted ? "current" : "todo",
    },
    {
      key: "result",
      title: rejected ? "Rejected" : "Verified",
      text: rejected
        ? "Your documents were not accepted. Upload updated documents to re-apply"
        : status === "approved"
        ? `Your account is verified${reviewedAt ? ` on ${formatDate(reviewedAt)}` : ""}`
        : "You can access the full dashboard once approved",
      state: finished ? (rejected ? "failed" : "done") : "todo",
    },
  ];

  return (
    <div>
      <ol className="space-y-0" aria-label="Verification progress">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex gap-3.5 pb-6 last:pb-0" aria-current={s.state === "current" ? "step" : undefined}>
            {i < steps.length - 1 && (
              <span aria-hidden="true" className={cx("absolute left-[1.0625rem] top-9 bottom-0 w-0.5", s.state === "done" ? "bg-brand-solid" : "bg-line")} />
            )}
            <span
              className={cx(
                "relative grid size-9 shrink-0 place-items-center rounded-full border-2",
                s.state === "done" && "border-brand-solid bg-brand-solid text-on-brand",
                s.state === "current" && "border-brand-solid bg-surface text-brand",
                s.state === "todo" && "border-line-strong bg-surface text-ink-3",
                s.state === "failed" && "border-danger bg-danger text-white"
              )}
            >
              {s.state === "done" ? <Check size={16} aria-hidden="true" /> : s.state === "failed" ? <X size={16} aria-hidden="true" /> : s.state === "current" ? <Clock size={16} aria-hidden="true" /> : <span className="tnum text-sm font-semibold">{i + 1}</span>}
            </span>
            <div className="min-w-0 pt-1">
              <p className={cx("text-sm font-semibold", s.state === "todo" ? "text-ink-3" : "text-ink")}>
                {s.title}
                <span className="sr-only"> ({s.state === "done" ? "completed" : s.state === "current" ? "current step" : s.state === "failed" ? "failed" : "upcoming"})</span>
              </p>
              <p className="mt-0.5 text-sm text-ink-2">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      {rejected && (
        <div role="alert" className="mt-5 flex gap-3 rounded-control bg-danger-soft p-4 text-sm">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-danger">Reason for rejection</p>
            <p className="mt-0.5 break-words text-ink">{rejectionReason || "No reason was provided. Please upload clear, valid documents and re-apply."}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function usePreview(file) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file || !file.type?.startsWith("image/")) {
      setUrl(null);
      return undefined;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

/**
 * One document slot: shows server-side document (view / delete) or a file picker with preview.
 */
export const DocumentCard = memo(function DocumentCard({ docType, document, selectedFile, onSelect, onClear, onDelete }) {
  const preview = usePreview(selectedFile);
  const inputId = `doc-${docType.fieldName}`;
  const statusIcon = document?.status === "approved" ? CheckCircle : document?.status === "rejected" ? XCircle : Clock;
  const StatusIcon = statusIcon;
  const showPicker = !document || document.status === "rejected";

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{docType.name}</h3>
          <p className="mt-0.5 text-sm text-ink-2">{docType.description}</p>
        </div>
        {document ? (
          <Badge tone={statusTone[document.status] || "neutral"} icon={<StatusIcon size={13} aria-hidden="true" />}>
            {statusLabel[document.status] || document.status}
          </Badge>
        ) : docType.required ? (
          <Badge tone={selectedFile ? "success" : "neutral"}>{selectedFile ? "Ready" : "Required"}</Badge>
        ) : (
          <Badge>Optional</Badge>
        )}
      </div>

      {document && (
        <div className="mt-4 flex items-center gap-3 rounded-control bg-surface-2 p-3">
          {isImageUrl(document.documentUrl) ? (
            <img src={document.documentUrl} alt={`${docType.name} preview`} width="48" height="48" loading="lazy" className="size-12 shrink-0 rounded-control object-cover" />
          ) : (
            <span className="grid size-12 shrink-0 place-items-center rounded-control bg-surface text-ink-3"><FileText size={20} aria-hidden="true" /></span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">Submitted {formatDate(document.submittedAt || document.uploadedAt)}</p>
            {document.reviewedAt && <p className="mt-0.5 text-sm text-ink-2">Reviewed {formatDate(document.reviewedAt)}</p>}
            {document.rejectionReason && <p className="mt-0.5 break-words text-sm text-danger">Reason: {document.rejectionReason}</p>}
            {document.status === "pending" && <p className="mt-0.5 text-sm text-ink-3">Waiting for review</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <a href={document.documentUrl} target="_blank" rel="noopener noreferrer" aria-label={`View ${docType.name}`} className="grid size-9 place-items-center rounded-control text-ink-2 hover:bg-surface hover:text-brand">
              <Eye size={17} aria-hidden="true" />
            </a>
            {document.status === "pending" && (
              <button type="button" onClick={() => onDelete(document._id)} aria-label={`Delete ${docType.name}`} className="grid size-9 cursor-pointer place-items-center rounded-control text-ink-2 hover:bg-danger-soft hover:text-danger">
                <Trash2 size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {showPicker && (
        <div className="mt-4">
          {selectedFile ? (
            <div className="flex items-center gap-3 rounded-control border border-success/30 bg-success-soft p-3">
              {preview ? (
                <img src={preview} alt={`Preview of ${selectedFile.name}`} width="48" height="48" className="size-12 shrink-0 rounded-control object-cover" />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-control bg-surface text-ink-3"><FileText size={20} aria-hidden="true" /></span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{selectedFile.name}</p>
                <p className="tnum text-xs text-ink-2">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB, ready to upload</p>
              </div>
              <button type="button" onClick={onClear} aria-label={`Remove ${selectedFile.name}`} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-control text-ink-2 hover:bg-surface hover:text-danger">
                <X size={17} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <input
                type="file"
                id={inputId}
                name={docType.fieldName}
                accept={docType.accept}
                onChange={(e) => {
                  onSelect(e.target.files[0]);
                  e.target.value = "";
                }}
                className="peer sr-only"
              />
              <label
                htmlFor={inputId}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-line-strong bg-surface-2 px-4 py-3 text-sm font-medium text-ink-2 transition-colors hover:border-brand hover:text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
              >
                {document ? <RefreshCw size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
                {document ? "Upload a replacement" : "Choose file"}
              </label>
              <p className="mt-2 text-xs text-ink-3">{docType.accept.replace(/\./g, "").split(",").join(", ")}. Max 5 MB.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
});
