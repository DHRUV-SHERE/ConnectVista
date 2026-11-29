export const STATUS = {
  pending: { label: "Pending", tone: "warning" },
  accepted: { label: "Accepted", tone: "brand" },
  confirmed: { label: "Confirmed", tone: "brand" },
  "in-progress": { label: "In progress", tone: "brand" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  rejected: { label: "Rejected", tone: "danger" },
  disputed: { label: "Disputed", tone: "warning" },
};
export const statusInfo = (s) => STATUS[s] || { label: s || "Unknown", tone: "neutral" };

export const ACTIVE_STATUSES = ["pending", "accepted", "confirmed", "in-progress"];

export const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "";

export const formatTime = (t) => {
  if (!t) return "";
  const [h, m] = t.split(":");
  const hour = parseInt(h, 10);
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? "PM" : "AM"}`;
};

export const formatDistance = (km) =>
  km == null ? "" : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;

export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
