import { useState } from "react";
import { Zap } from "lucide-react";
import toast from "react-hot-toast";
import { serviceAPI } from "../../services/serviceAPI";
import { sendNewBookingEmail } from "../../services/emailService";
import { Modal, Button, Input, Textarea, Select, Badge } from "../../components/ui";

// Time slots in 24-hour format for the API
const TIME_SLOTS = [
  ["09:00 AM", "09:00"], ["10:00 AM", "10:00"], ["11:00 AM", "11:00"], ["12:00 PM", "12:00"],
  ["01:00 PM", "13:00"], ["02:00 PM", "14:00"], ["03:00 PM", "15:00"], ["04:00 PM", "16:00"],
  ["05:00 PM", "17:00"], ["06:00 PM", "18:00"],
];

const BookingModal = ({ provider, onClose, onSuccess }) => {
  const [bookingData, setBookingData] = useState({
    date: "", time: "", address: "", description: "", phone: "", duration: "1", priority: "normal",
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const services = provider.services || provider.serviceDetails?.subServices || [];
  const mainService = provider.serviceDetails?.mainService || provider.mainService || "";
  const mainServiceName = typeof mainService === "string" ? mainService : mainService?.name || "";

  const set = (key) => (e) => {
    setBookingData((d) => ({ ...d, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const basePrice = provider.serviceDetails?.minPrice || provider.startingPrice || 500;
  const total = Math.round(basePrice * parseInt(bookingData.duration, 10) * (bookingData.priority === "urgent" ? 1.5 : 1));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!bookingData.date) next.date = "Pick a date";
    if (!bookingData.time) next.time = "Pick a time slot";
    if (!bookingData.address.trim()) next.address = "Enter the service address";
    if (!bookingData.phone.trim()) next.phone = "Enter a contact number";
    setErrors(next);
    if (Object.keys(next).length) return;

    setIsSubmitting(true);
    try {
      const response = await serviceAPI.createBooking({
        providerId: provider._id || provider.id,
        serviceId: provider.serviceDetails?.mainService?.serviceId || null,
        bookingDate: bookingData.date,
        bookingTime: bookingData.time,
        priority: bookingData.priority,
        serviceAddress: {
          sameAsSeeker: false,
          street: bookingData.address,
          city: provider.businessAddress?.city || "",
          state: provider.businessAddress?.state || "",
          pinCode: "",
        },
        additionalNote: bookingData.description || "",
        contactPhone: bookingData.phone,
      });

      if (response.success) {
        toast.success("Booking request sent");
        try {
          const booking = response.data;
          const providerEmail = booking.providerId?.userId?.email;
          if (providerEmail) {
            await sendNewBookingEmail({
              provider_name: provider.businessName || provider.name,
              provider_email: providerEmail,
              seeker_name: booking.seekerId?.name,
              service_type: mainServiceName,
              booking_date: new Date(booking.bookingDate).toLocaleDateString(),
              booking_time: booking.bookingTime,
              view_booking_link: `${window.location.origin}/service-provider/bookings`,
            });
          }
        } catch (emailError) {
          console.error("Failed to send booking email:", emailError);
        }
        onSuccess?.(response.data);
        onClose();
      } else {
        toast.error(response.message || "Failed to create booking");
      }
    } catch (error) {
      console.error("Booking error:", error);
      toast.error(error.response?.data?.message || "Could not create the booking. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const today = new Date().toISOString().split("T")[0];

  return (
    <Modal
      open
      onClose={isSubmitting ? undefined : onClose}
      dismissible={!isSubmitting}
      size="lg"
      title="Book service"
      description={provider.businessName || provider.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button type="submit" form="booking-form" loading={isSubmitting}>Confirm booking</Button>
        </>
      }
    >
      <form id="booking-form" onSubmit={handleSubmit} noValidate className="space-y-5 pt-1">
        {(services.length > 0 || mainServiceName) && (
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Services offered</p>
            <div className="flex flex-wrap gap-2">
              {mainServiceName && <Badge tone="brand">{mainServiceName}</Badge>}
              {services.map((s, i) => (
                <Badge key={i}>{typeof s === "string" ? s : s.name}</Badge>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Date" type="date" required min={today} value={bookingData.date} onChange={set("date")} disabled={isSubmitting} error={errors.date} />
          <Select label="Time slot" required value={bookingData.time} onChange={set("time")} disabled={isSubmitting} error={errors.time}>
            <option value="">Select time</option>
            {TIME_SLOTS.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Select label="Duration" value={bookingData.duration} onChange={set("duration")} disabled={isSubmitting}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => <option key={h} value={h}>{h} hour{h > 1 ? "s" : ""}</option>)}
          </Select>
          <Select label="Priority" value={bookingData.priority} onChange={set("priority")} disabled={isSubmitting}>
            <option value="normal">Standard</option>
            <option value="urgent">Urgent (+50%)</option>
          </Select>
        </div>

        <Textarea label="Service address" required rows={2} placeholder="House / street, area, landmark" value={bookingData.address} onChange={set("address")} disabled={isSubmitting} error={errors.address} />
        <Input label="Phone number" type="tel" required autoComplete="tel" placeholder="+91 98765 43210" value={bookingData.phone} onChange={set("phone")} disabled={isSubmitting} error={errors.phone} />
        <Textarea label="Notes for the provider" hint="Optional" rows={3} placeholder="Anything the provider should know before arriving" value={bookingData.description} onChange={set("description")} disabled={isSubmitting} />

        <dl className="rounded-card bg-surface-2 p-4 text-sm">
          <div className="flex justify-between py-0.5"><dt className="text-ink-2">Base rate</dt><dd className="tnum text-ink">₹{basePrice}/hr</dd></div>
          <div className="flex justify-between py-0.5"><dt className="text-ink-2">Duration</dt><dd className="tnum text-ink">{bookingData.duration} hr</dd></div>
          {bookingData.priority === "urgent" && (
            <div className="flex justify-between py-0.5"><dt className="inline-flex items-center gap-1 text-ink-2"><Zap size={14} aria-hidden="true" />Urgent charge</dt><dd className="tnum text-danger">+50%</dd></div>
          )}
          <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold">
            <dt className="text-ink">Estimated total</dt><dd className="tnum font-display text-lg text-brand">₹{total}</dd>
          </div>
          <p className="mt-1 text-xs text-ink-3">Final price may vary. A 5% platform fee is added.</p>
        </dl>
      </form>
    </Modal>
  );
};

export default BookingModal;
