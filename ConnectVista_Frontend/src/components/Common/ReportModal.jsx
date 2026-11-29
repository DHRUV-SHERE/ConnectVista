import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { accountAPI } from "../../services/accountAPI";
import { Button, Modal, Select, Textarea } from "../ui";

const REASONS = {
  review: [["abusive", "Abusive or offensive"], ["fake", "Fake or not a real customer"], ["inappropriate", "Inappropriate content"], ["spam", "Spam"], ["other", "Other"]],
  booking: [["no-show", "No-show"], ["overcharge", "Overcharged"], ["poor-service", "Poor service"], ["safety", "Safety concern"], ["abusive", "Abusive behaviour"], ["other", "Other"]],
  provider: [["poor-service", "Poor service"], ["overcharge", "Overcharged"], ["safety", "Safety concern"], ["fake", "Fake or misleading profile"], ["abusive", "Abusive behaviour"], ["other", "Other"]],
  seeker: [["abusive", "Abusive behaviour"], ["no-show", "No-show"], ["fake", "Fake booking"], ["safety", "Safety concern"], ["other", "Other"]],
};
const TITLES = { review: "Report this review", booking: "Report a problem with this booking", provider: "Report this provider", seeker: "Report this customer" };

/**
 * Complaint dialog. target = { type: 'review'|'booking'|'provider'|'seeker', id }; open when target is set.
 * Our team reviews every report; the reporter is notified of the outcome.
 */
export default function ReportModal({ target, onClose }) {
  const type = target?.type;
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (target) { setReason(REASONS[target.type][0][0]); setDetails(""); }
  }, [target]);

  const submit = async () => {
    setBusy(true);
    try {
      await accountAPI.report(target.type, target.id, reason, details.trim() || undefined);
      toast.success("Report sent. Our team will review it.");
      onClose(true);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not send the report");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!target}
      onClose={busy ? undefined : () => onClose(false)}
      dismissible={!busy}
      size="sm"
      title={type ? TITLES[type] : ""}
      description="Tell us what went wrong. Reports are reviewed by our team and are not shown to the other party."
      footer={<><Button variant="secondary" onClick={() => onClose(false)} disabled={busy}>Cancel</Button><Button onClick={submit} loading={busy}>Send report</Button></>}
    >
      {type && (
        <div className="space-y-4 pt-1">
          <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS[type].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Textarea label="Details" hint="Optional" rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="What happened?" />
        </div>
      )}
    </Modal>
  );
}
