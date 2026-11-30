import { useEffect, useMemo, useState } from "react";
import { Info, Zap } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { accountAPI } from "../../services/accountAPI";
import toast from "react-hot-toast";
import { serviceAPI } from "../../services/serviceAPI";
import { sendNewBookingEmail } from "../../services/emailService";
import { serviceLabel } from "../../components/User/serviceLabel";
import { Modal, Button, Input, Textarea, Select, Badge } from "../../components/ui";

// Time slots in 24-hour format for the API
const TIME_SLOTS = [
  ["09:00 AM", "09:00"], ["10:00 AM", "10:00"], ["11:00 AM", "11:00"], ["12:00 PM", "12:00"],
  ["01:00 PM", "13:00"], ["02:00 PM", "14:00"], ["03:00 PM", "15:00"], ["04:00 PM", "16:00"],
  ["05:00 PM", "17:00"], ["06:00 PM", "18:00"],
];

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const BookingModal = ({ provider, onClose, onSuccess }) => {
  const { user } = useAuth();
  const [schedule, setSchedule] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [bookingData, setBookingData] = useState({
    date: "", time: "", address: "", description: "", phone: "", priority: "normal",
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const providerId = provider._id || provider.id;
  useEffect(() => {
    let alive = true;
    serviceAPI.getProviderProfile(providerId).then((r) => { if (alive) setSchedule(r?.data?.schedule || null); }).catch(() => {});
    accountAPI.listAddresses().then((r) => {
      if (!alive) return;
      const list = r?.data || [];
      setAddresses(list);
      const def = list.find((a) => a.isDefault) || list[0];
      if (def) setBookingData((d) => (d.address ? d : { ...d, address: [def.street, def.city, def.state, def.pinCode].filter(Boolean).join(", ") }));
    }).catch(() => {});
    if (user?.phone) setBookingData((d) => (d.phone ? d : { ...d, phone: user.phone }));
    return () => { alive = false; };
  }, [providerId, user?.phone]);

  // Why the chosen date cannot be booked (leave day / weekly day off / provider paused), or null
  const dateProblem = useMemo(() => {
    if (!schedule || !bookingData.date) return null;
    if (schedule.isAvailable === false) return "This provider is not accepting bookings right now.";
    if ((schedule.timeOff || []).includes(bookingData.date)) return "This provider is on leave on that date.";
    const day = WEEKDAYS[new Date(`${bookingData.date}T00:00:00`).getDay()];
    if (schedule.weeklySchedule?.[day] && schedule.weeklySchedule[day].isAvailable === false) return `This provider does not work on ${day[0].toUpperCase()}${day.slice(1)}s.`;
    return null;
  }, [schedule, bookingData.date]);

  const services = provider.services || provider.serviceDetails?.subServices || [];
  const mainService = provider.serviceDetails?.mainService || provider.mainService || "";
  const mainServiceName = serviceLabel(mainService);

  const set = (key) => (e) => {
    setBookingData((d) => ({ ...d, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  // Mirrors the server: the visiting charge (provider's starting price) plus a 2% service fee is due on booking;
  // the price of the work itself is quoted by the provider in the invoice.
  const rate = provider.serviceDetails?.minPrice || provider.startingPrice || null;
  const visiting = provider.startingPrice || 200;
  const serviceFee = Math.round(visiting * 0.02);
  const dueNow = visiting + serviceFee;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!bookingData.date) next.date = "Pick a date";
    else if (dateProblem) next.date = dateProblem;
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

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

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
          <Input label="Date" type="date" required min={today} value={bookingData.date} onChange={set("date")} disabled={isSubmitting} error={errors.date || dateProblem || undefined} />
          <Select label="Time slot" required value={bookingData.time} onChange={set("time")} disabled={isSubmitting} error={errors.time}>
            <option value="">Select time</option>
            {TIME_SLOTS.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Select label="Priority" value={bookingData.priority} onChange={set("priority")} disabled={isSubmitting}>
            <option value="normal">Standard</option>
            <option value="urgent">Urgent (flagged to the provider)</option>
          </Select>
        </div>

        {addresses.length > 1 && (
          <Select label="Saved addresses" value="" onChange={(e) => { const a = addresses.find((x) => x._id === e.target.value); if (a) setBookingData((d) => ({ ...d, address: [a.street, a.city, a.state, a.pinCode].filter(Boolean).join(", ") })); }}>
            <option value="">Use a saved address</option>
            {addresses.map((a) => <option key={a._id} value={a._id}>{a.label} - {a.street}, {a.city}</option>)}
          </Select>
        )}
        <Textarea label="Service address" required rows={2} placeholder="House / street, area, landmark" value={bookingData.address} onChange={set("address")} disabled={isSubmitting} error={errors.address} />
        <Input label="Phone number" type="tel" required autoComplete="tel" placeholder="+91 98765 43210" value={bookingData.phone} onChange={set("phone")} disabled={isSubmitting} error={errors.phone} />
        <Textarea label="Notes for the provider" hint="Optional" rows={3} placeholder="Anything the provider should know before arriving" value={bookingData.description} onChange={set("description")} disabled={isSubmitting} />

        <dl className="rounded-card bg-surface-2 p-4 text-sm">
          {rate != null && <div className="flex justify-between py-0.5"><dt className="text-ink-2">Service rates from</dt><dd className="tnum text-ink">{`₹${rate.toLocaleString("en-IN")}`}</dd></div>}
          <div className="flex justify-between py-0.5"><dt className="text-ink-2">Visiting charge</dt><dd className="tnum text-ink">{`₹${visiting.toLocaleString("en-IN")}`}</dd></div>
          <div className="flex justify-between py-0.5"><dt className="text-ink-2">Service fee (2%)</dt><dd className="tnum text-ink">{`₹${serviceFee.toLocaleString("en-IN")}`}</dd></div>
          {bookingData.priority === "urgent" && (
            <div className="flex justify-between py-0.5"><dt className="inline-flex items-center gap-1 text-ink-2"><Zap size={14} aria-hidden="true" />Urgent request</dt><dd className="text-ink-2">Marked as priority</dd></div>
          )}
          <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold">
            <dt className="text-ink">Due on booking</dt><dd className="tnum font-display text-lg text-brand">{`₹${dueNow.toLocaleString("en-IN")}`}</dd>
          </div>
          <p className="mt-1 text-xs text-ink-3">The provider quotes the cost of the work in your invoice once the job is done.</p>
        </dl>
        <p className="flex items-start gap-2 text-xs text-ink-3"><Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />Cancellation policy: you can cancel or reschedule from My Bookings until the job is completed, with no cancellation fee from ConnectVista. Online payments for a cancelled booking are refunded after our team reviews them. See the <a href="/refund" target="_blank" rel="noreferrer" className="underline">refund policy</a>.</p>
      </form>
    </Modal>
  );
};

export default BookingModal;
