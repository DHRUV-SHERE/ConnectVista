import LegalPage from "../../components/Common/LegalPage";

export default function PrivacyPolicy() {
  const lastUpdated = "March 19, 2026";

  const sections = [
    {
      title: "1. Information We Collect",
      content: `Personal Information:
      • Name, email address, phone number
      • Profile photos and business information
      • Location data (when you use geolocation features)
      • Payment information (processed securely)
      
      Usage Information:
      • Pages visited and features used
      • Search queries and booking history
      • Device information and IP address
      • Cookies and similar technologies`
    },
    {
      title: "2. How We Use Your Information",
      content: `We use your information to:
      • Provide and improve our services
      • Process bookings and payments
      • Send notifications about your bookings
      • Communicate important updates
      • Personalize your experience
      • Prevent fraud and ensure security
      • Comply with legal obligations
      • Generate analytics and insights`
    },
    {
      title: "3. Information Sharing",
      content: `We share your information with:
      
      Service Providers: Name, contact details, and booking information
      Payment Processors: Payment information for transactions
      Analytics Services: Anonymized usage data
      Legal Authorities: When required by law
      
      We do NOT:
      • Sell your personal information
      • Share data without your consent
      • Use your data for spam`
    },
    {
      title: "4. Data Security",
      content: `We protect your data through:
      • Encrypted data transmission (HTTPS/SSL)
      • Secure password hashing (bcrypt)
      • Regular security audits
      • Access controls and authentication
      • Secure cloud infrastructure
      
      However, no system is 100% secure. Please use strong passwords and report suspicious activity.`
    },
    {
      title: "5. Your Rights",
      content: `You have the right to:
      • Access your personal data
      • Correct inaccurate information
      • Delete your account and data
      • Export your data
      • Opt-out of marketing communications
      • Restrict data processing
      • Object to automated decisions
      
      Contact us to exercise these rights.`
    },
    {
      title: "6. Cookies and Tracking",
      content: `We use cookies for:
      • Authentication and session management
      • User preferences
      • Analytics and performance monitoring
      • Security and fraud prevention
      
      You can control cookies through your browser settings. Disabling cookies may affect functionality.`
    },
    {
      title: "7. Third-Party Services",
      content: `We integrate with:
      • Payment gateways (Razorpay/Stripe)
      • Email services (SMTP provider)
      • Cloud storage (Cloudinary)
      • Analytics platforms
      
      These services have their own privacy policies. We are not responsible for their practices.`
    },
    {
      title: "8. Children's Privacy",
      content: `ConnectVista is not intended for users under 18 years of age. We do not knowingly collect data from children. If you believe a child has provided us with personal information, please contact us immediately.`
    },
    {
      title: "9. Data Retention",
      content: `We retain your data:
      • Active accounts: Indefinitely
      • Closed accounts: Up to 90 days
      • Transaction records: 7 years (legal requirement)
      • Analytics data: Anonymized and retained
      
      You can request data deletion at any time.`
    },
    {
      title: "10. International Data Transfers",
      content: `Your data may be transferred to and processed in different countries. We ensure adequate protection through:
      • Standard contractual clauses
      • Data protection agreements
      • Compliance with GDPR and local laws`
    },
    {
      title: "11. Changes to Privacy Policy",
      content: `We may update this Privacy Policy periodically. We will notify you of significant changes via:
      • Email notification
      • Platform announcements
      • Updated "Last Updated" date
      
      Continued use after changes constitutes acceptance.`
    },
    {
      title: "12. Contact Us",
      content: `For privacy-related questions or to exercise your rights:
      
      Email: support.connectvista@gmail.com
      Phone: +91 93168 46548
      Address: Naroda, Ahmedabad, Gujarat - 382330
      
      Response time: Within 7 business days`
    }
  ];
  const highlights = [
    { title: "We don't sell data", text: "Your information is never sold to third parties." },
    { title: "Encrypted and secure", text: "Data is encrypted and securely stored." },
    { title: "Full control", text: "Access, download, or delete your data anytime." },
  ];

  return (
    <LegalPage
      title="Privacy Policy"
      description="How ConnectVista collects, uses and protects your personal information."
      intro="Your privacy is important to us. This policy explains how we collect, use, and protect your personal information."
      lastUpdated={lastUpdated}
      highlights={highlights}
      sections={sections}
      cta={{ title: "Your privacy matters", text: "Questions about your data? We are happy to help.", to: "/contact", label: "Contact us" }}
    />
  );
}
