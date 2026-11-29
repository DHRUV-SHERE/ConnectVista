import LegalPage from "../../components/Common/LegalPage";

export default function CookiePolicy() {
  const lastUpdated = "March 19, 2026";

  const sections = [
    {
      title: "1. What are cookies?",
      content: `Cookies are small text files stored on your device when you visit a website. They help us remember your preferences, keep you logged in, and understand how you use our platform. Cookies enhance your browsing experience and help us improve our services.`,
    },
    {
      title: "2. Essential cookies (required)",
      content: `These cookies are necessary for the platform to function properly:
      • **Authentication:** Keep you logged in (JWT tokens)
      • **Security:** Prevent cross-site attacks and fraud
      • **Session management:** Maintain your active session
      Essential cookies cannot be disabled as they are required for core functionality.`,
    },
    {
      title: "3. Functional cookies (optional)",
      content: `These cookies remember your preferences and choices:
      • **Language:** Remember your preferred language
      • **Location:** Store your location preferences
      • **Filters:** Remember your search filters
      • **Theme:** Store display preferences`,
    },
    {
      title: "4. Analytics cookies (optional)",
      content: `These cookies help us understand how you use the platform:
      • **Usage statistics:** Pages visited, time spent
      • **Performance:** Load times, errors encountered
      • **User behavior:** Click patterns, navigation flow
      • **Device information:** Browser type, screen size
      Data is anonymized and used only for improvement.`,
    },
    {
      title: "5. Cookie duration",
      content: `• **Session cookies:** Temporary cookies that expire when you close your browser. Used for session management and security.
      • **Persistent cookies:** Remain on your device for a set period (up to 30 days). Used for remembering preferences and login status.`,
    },
    {
      title: "6. Third-party cookies",
      content: `We use some third-party services that may set their own cookies:
      • **Payment gateways:** Razorpay/Stripe for secure payment processing
      • **Email services:** SMTP-based transactional email delivery
      • **Cloud storage:** Cloudinary for image hosting
      These third-party services have their own cookie policies. We recommend reviewing their policies.`,
    },
    {
      title: "7. How to manage cookies",
      content: `You can control and delete cookies through your browser settings:
      • **Chrome:** Settings → Privacy and Security → Cookies
      • **Firefox:** Options → Privacy & Security → Cookies
      • **Safari:** Preferences → Privacy → Manage Website Data
      • **Edge:** Settings → Cookies and Site Permissions
      Important: disabling essential cookies will prevent you from logging in and using core features of ConnectVista. Optional cookies can be disabled without affecting functionality, but may reduce personalization.`,
    },
    {
      title: "8. Do Not Track (DNT)",
      content: `We respect the "Do Not Track" browser setting. When DNT is enabled, we will not use analytics or marketing cookies. However, essential cookies for authentication and security will still be used.`,
    },
    {
      title: "9. Changes to this policy",
      content: `We may update this Cookie Policy from time to time. Any changes will be posted on this page with an updated "Last Updated" date. We encourage you to review this policy periodically.`,
    },
    {
      title: "10. Questions about cookies?",
      content: `If you have questions about our use of cookies, please contact us:
      • Email: support.connectvista@gmail.com
      • Phone: +91 93168 46548
      • Address: Naroda, Ahmedabad, Gujarat - 382330`,
    },
  ];

  return (
    <LegalPage
      title="Cookie Policy"
      description="How ConnectVista uses cookies and similar technologies."
      intro="This policy explains how ConnectVista uses cookies and similar technologies to enhance your experience."
      lastUpdated={lastUpdated}
      sections={sections}
      cta={{ title: "We value your privacy", text: "Cookies help us provide a better experience while respecting your choices.", to: "/privacy", label: "Read Privacy Policy" }}
    />
  );
}
