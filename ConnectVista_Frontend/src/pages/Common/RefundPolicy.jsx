import LegalPage from "../../components/Common/LegalPage";

export default function RefundPolicy() {
  const lastUpdated = "March 19, 2026";

  const highlights = [
    { title: "24+ hours before", text: "100% refund to wallet" },
    { title: "12-24 hours before", text: "50% refund to wallet" },
    { title: "Under 12 hours", text: "No refund" },
  ];

  const sections = [
    {
      title: "1. Booking cancellation by seeker",
      content: `Cancellation before service starts:
      • **24+ hours before booking:** 100% refund credited to your wallet
      • **12-24 hours before booking:** 50% refund credited to your wallet
      • **Less than 12 hours:** No refund (payment retained by provider)
      • **No-show:** No refund
      All refunds are processed as wallet credits, not to the original payment method.`,
    },
    {
      title: "2. Booking rejection by provider",
      content: `If a service provider rejects your booking:
      • 100% refund credited to your wallet immediately
      • No cancellation fees apply
      • You can rebook with another provider instantly
      • Original booking request is marked as "Rejected"`,
    },
    {
      title: "3. Service not delivered",
      content: `If the provider fails to deliver the service:
      • Full refund to wallet after verification
      • Report within 24 hours of scheduled booking time
      • Provide evidence (photos, messages, etc.)
      • Our team will investigate and resolve within 3-5 business days
      • Provider may face penalties or suspension`,
    },
    {
      title: "4. Platform commission",
      content: `ConnectVista charges a 10-15% commission on all completed bookings:
      • Commission is non-refundable in all cases
      • Deducted from provider's earnings
      • Used for platform maintenance, support, and security
      • Seekers pay the full booking amount (commission included)`,
    },
    {
      title: "5. Subscription refunds",
      content: `For provider subscription plans:
      • **No refunds** for partial subscription periods
      • Cancel anytime, but subscription remains active until expiry
      • No pro-rated refunds if cancelled mid-cycle
      • Auto-renewal can be disabled from settings
      • Downgrading plans may result in feature restrictions`,
    },
    {
      title: "6. Wallet credits",
      content: `All refunds are processed as wallet credits:
      • Credits added to your ConnectVista wallet instantly
      • Can be used for future bookings
      • Wallet balance never expires
      • Minimum withdrawal amount: ₹500 (for providers)
      • Withdrawal processing time: 3-5 business days`,
    },
    {
      title: "7. Dispute resolution",
      content: `In case of refund disputes:
      • Contact our support team within 7 days of the booking
      • Provide booking ID and relevant details
      • We will mediate between seeker and provider
      • Decision is based on evidence and platform policies
      • Final decision by ConnectVista team is binding`,
    },
    {
      title: "8. Contact for refunds",
      content: `For refund-related queries:
      • Email: support.connectvista@gmail.com
      • Phone: +91 93168 46548
      • Response time: Within 24-48 hours
      • Include booking ID in all communications`,
    },
  ];

  return (
    <LegalPage
      title="Refund Policy"
      description="Terms for booking cancellations, refunds and wallet credits on ConnectVista."
      intro="This policy outlines the terms for booking cancellations, refunds, and wallet credits on ConnectVista."
      lastUpdated={lastUpdated}
      highlights={highlights}
      sections={sections}
      cta={{ title: "Need help with a refund?", text: "Our support team is ready to assist you with any refund concerns.", to: "/contact", label: "Contact support" }}
    />
  );
}
