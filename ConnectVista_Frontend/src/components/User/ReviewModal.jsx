import { useEffect, useState } from "react";
import { Star, Sparkles, Send, Clock } from "lucide-react";
import { generateAIReview, getReviewTags, isAIAvailable } from "../../utils/gemini";
import { serviceAPI } from "../../services/serviceAPI";
import { toast } from "react-hot-toast";
import { Modal, Button, Textarea, cx } from "../ui";

const LABELS = ["Select your rating", "Poor", "Below average", "Average", "Very good", "Excellent"];

function ReviewForm({ booking, onClose, onSuccess }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [selectedTags, setSelectedTags] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    isAIAvailable().then((ok) => { if (alive) setAiAvailable(ok); });
    return () => { alive = false; };
  }, []);
  const serviceName = booking.serviceId?.name || "";
  const [availableTags] = useState(() => getReviewTags(serviceName));

  const toggleTag = (tag) =>
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  const handleAI = async () => {
    if (rating === 0) return toast.error("Choose a star rating first");
    setIsGenerating(true);
    try {
      const generated = await generateAIReview(rating, selectedTags, serviceName || "Service");
      if (generated) {
        setReviewText(generated);
        toast.success("Draft ready. Edit it before you submit.");
      } else toast.error("Could not draft a review. Please write your own.");
    } catch {
      toast.error("Could not draft a review. Please write your own.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (rating === 0) return toast.error("Choose a star rating");
    setIsSubmitting(true);
    try {
      const response = await serviceAPI.submitReview({ bookingId: booking._id, rating, reviewText: reviewText.trim() || (selectedTags.length ? `Highlights: ${selectedTags.join(", ")}` : "") });
      if (response.success) {
        toast.success("Thanks, your review is live");
        onSuccess?.();
        onClose();
      } else toast.error(response.message || "Failed to submit review");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to submit review");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNotNow = async () => {
    try {
      await serviceAPI.setReviewReminder(booking._id);
      toast.success("We will remind you later");
    } catch {
      /* closing anyway */
    }
    onClose();
  };

  const shown = hover || rating;

  return (
    <Modal
      open
      onClose={onClose}
      title="Rate your service"
      description={`How was your experience with ${booking.providerId?.businessName || "the provider"}?`}
      footer={
        <>
          <Button variant="ghost" onClick={handleNotNow} iconLeft={<Clock size={16} aria-hidden="true" />}>Not now</Button>
          <Button onClick={handleSubmit} loading={isSubmitting} disabled={rating === 0} iconLeft={<Send size={16} aria-hidden="true" />}>
            Submit review
          </Button>
        </>
      }
    >
      <div className="space-y-6 pt-1">
        <fieldset className="flex flex-col items-center gap-1">
          <legend className="sr-only">Star rating</legend>
          <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onMouseEnter={() => setHover(star)}
                onClick={() => setRating(star)}
                aria-label={`${star} star${star > 1 ? "s" : ""}`}
                aria-pressed={rating === star}
                className="grid size-11 place-items-center rounded-full transition-transform active:scale-90 cursor-pointer"
              >
                <Star size={32} className={cx("transition-colors", shown >= star ? "fill-sun text-sun" : "text-line-strong")} aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="text-sm font-medium text-ink-2" aria-live="polite">{LABELS[shown]}</p>
        </fieldset>

        {availableTags.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-ink">What went well?</p>
            <div className="flex flex-wrap gap-2">
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-pressed={selectedTags.includes(tag)}
                  className={cx(
                    "h-9 rounded-full border px-3.5 text-sm font-medium transition-colors cursor-pointer",
                    selectedTags.includes(tag) ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong text-ink-2 hover:bg-surface-2"
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="review-text" className="text-sm font-medium text-ink">Your review</label>
            {aiAvailable && <Button variant="link" size="sm" onClick={handleAI} loading={isGenerating} disabled={rating === 0} iconLeft={<Sparkles size={14} aria-hidden="true" />} className="text-xs">
              Draft with AI
            </Button>}
          </div>
          <Textarea id="review-text" rows={4} value={reviewText} onChange={(e) => setReviewText(e.target.value)} placeholder="Tell others about the quality, timing and communication" />
        </div>
      </div>
    </Modal>
  );
}

/** Remounts the form for each booking so state resets naturally. */
const ReviewModal = ({ isOpen, onClose, booking, onSuccess }) => {
  if (!isOpen || !booking) return null;
  return <ReviewForm key={booking._id} booking={booking} onClose={onClose} onSuccess={onSuccess} />;
};

export default ReviewModal;
