import { Link } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  Building,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  Hammer,
  MessageSquare,
  MapPin,
  Paintbrush,
  Plug,
  Quote,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  WashingMachine,
  Wrench,
} from "lucide-react";
import SEO, { faqLd, organizationLd, websiteLd } from "../../components/SEO";
import { Badge, Button, Card } from "../../components/ui";

/* ----------------------------- content ----------------------------- */

const categories = [
  { name: "Plumbing & Water", icon: Wrench, note: "Leaks, taps, geysers, RO" },
  { name: "Electrical", icon: Plug, note: "Wiring, fans, inverters, CCTV" },
  { name: "Carpentry & Woodwork", icon: Hammer, note: "Furniture, doors, repairs" },
  { name: "Painting & Polishing", icon: Paintbrush, note: "Interior, exterior, polish" },
  { name: "Appliance Repair", icon: WashingMachine, note: "AC, fridge, washing machine" },
  { name: "Cleaning & Sanitization", icon: Sparkles, note: "Deep clean, pest, tanks" },
  { name: "Civil & Construction", icon: Building, note: "Masonry, tiling, renovation" },
  { name: "Specialized Services", icon: BadgeCheck, note: "Niche skills, one-off jobs" },
];

const steps = [
  {
    icon: Search,
    title: "Find the right provider",
    text: "Search by service and location, then compare profiles, prices and reviews from real bookings.",
  },
  {
    icon: CalendarCheck,
    title: "Book in a few taps",
    text: "Pick a slot, describe the job and send the request. Providers accept, and you can chat in the app.",
  },
  {
    icon: Wallet,
    title: "Pay and review",
    text: "Pay securely online once the work is done, get an invoice, and leave a review to help the next person.",
  },
];

const trustPoints = [
  { icon: FileCheck2, title: "Document verification", text: "Providers submit business registration, government ID and address proof for review before they go live." },
  { icon: Star, title: "Reviews from completed jobs", text: "Only customers who completed a booking can rate a provider, so ratings reflect real work." },
  { icon: Wallet, title: "Secure online payments", text: "Pay through the platform with a receipt for every booking. No cash handled off the record." },
  { icon: MessageSquare, title: "In-app chat and support", text: "Talk to your provider about the job and reach our support team if something goes wrong." },
];

const testimonials = [
  { name: "Rahul M.", role: "Service seeker", text: "I found a verified electrician within minutes. Seeing his profile and reviews first made booking feel low-risk." },
  { name: "Sarah K.", role: "Plumber", text: "A steady stream of local requests. The platform handles invoicing and payments so I can focus on the work." },
  { name: "Emily C.", role: "Cleaning business owner", text: "Reviews built trust with new customers quickly, and managing bookings in one place saves me hours." },
];

const faqs = [
  { q: "How does ConnectVista verify service providers?", a: "Providers upload business registration, a government ID and address proof. Our team reviews these documents before a provider can accept bookings. Verification does not guarantee the quality of any individual job, so we also show reviews from completed bookings." },
  { q: "Is it free to sign up?", a: "Creating an account is free for service seekers and providers. Providers can choose a subscription plan for additional features, and a platform commission applies to completed bookings, as described in our Terms of Service." },
  { q: "How do payments work?", a: "Payments are made online through the platform. You receive an invoice for each booking. Refunds follow our Refund Policy." },
  { q: "What if something goes wrong with a booking?", a: "Contact your provider through in-app chat first. If it is not resolved, contact our support team and we will help mediate." },
  { q: "Can I offer services in more than one category?", a: "Yes. Providers can list multiple services and set the area they are willing to travel to." },
];

/* ----------------------------- sections ----------------------------- */

function BookingPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-brand-soft/70 blur-2xl" />
      <Card padding="none" className="overflow-hidden shadow-lg">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <span className="text-sm font-medium text-ink-2">Booking request</span>
          <Badge tone="neutral">Sample preview</Badge>
        </div>
        <div className="space-y-5 p-5">
          <div className="flex items-center gap-3.5">
            <span className="grid size-12 place-items-center rounded-full bg-brand-solid font-display text-lg font-bold text-on-brand">AP</span>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-display font-semibold text-ink">
                Arjun Patel <BadgeCheck size={17} className="text-brand" />
              </p>
              <p className="text-sm text-ink-3">Electrician &middot; 4 km away</p>
            </div>
            <span className="ml-auto flex items-center gap-1 text-sm font-semibold text-ink tnum">
              <Star size={15} className="fill-sun text-sun" /> 4.8
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-control bg-surface-2 p-3">
              <dt className="text-ink-3">Service</dt>
              <dd className="mt-0.5 font-medium text-ink">Fan installation</dd>
            </div>
            <div className="rounded-control bg-surface-2 p-3">
              <dt className="text-ink-3">When</dt>
              <dd className="mt-0.5 font-medium text-ink">Tomorrow, 11:00</dd>
            </div>
          </dl>
          <ul className="space-y-2 text-sm text-ink-2">
            <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-success" /> Documents verified</li>
            <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-success" /> Pay securely after the job</li>
          </ul>
          <div className="flex h-11 items-center justify-center rounded-control bg-brand-solid text-sm font-semibold text-on-brand">
            Send request
          </div>
        </div>
      </Card>
    </div>
  );
}

const Hero = () => (
  <section className="relative overflow-hidden">
    <div className="absolute inset-0 -z-10 bg-grid opacity-40 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" />
    <div className="container-page grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-28">
      <div>
        <Badge tone="brand" icon={<ShieldCheck size={14} aria-hidden="true" />} className="rise">
          Verified local providers
        </Badge>
        <h1 className="rise mt-5 font-display text-display font-bold text-ink" style={{ "--i": 1 }}>
          Book local pros <span className="text-brand">you can trust.</span>
        </h1>
        <p className="rise mt-6 max-w-xl text-lg leading-relaxed text-ink-2" style={{ "--i": 2 }}>
          ConnectVista connects you with verified plumbers, electricians, cleaners and more in your
          area. Compare profiles, book a slot, chat, and pay securely, all in one place.
        </p>
        <div className="rise mt-9 flex flex-col gap-3 sm:flex-row" style={{ "--i": 3 }}>
          <Button as={Link} to="/user/signup" size="lg" iconLeft={<Search size={18} aria-hidden="true" />}>
            Find a service
          </Button>
          <Button as={Link} to="/service-provider/signup" size="lg" variant="secondary" iconLeft={<Building size={18} aria-hidden="true" />}>
            Become a provider
          </Button>
        </div>
        <p className="rise mt-5 text-sm text-ink-3" style={{ "--i": 4 }}>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-brand underline underline-offset-4">Log in</Link>
        </p>
      </div>
      <div className="rise" style={{ "--i": 3 }}>
        <BookingPreview />
      </div>
    </div>
  </section>
);

const SectionHead = ({ title, text, className = "" }) => (
  <div className={`max-w-2xl ${className}`}>
    <h2 className="font-display text-h1 font-bold text-ink">{title}</h2>
    {text && <p className="mt-4 text-lg text-ink-2">{text}</p>}
  </div>
);

const Categories = () => (
  <section className="border-y border-line bg-surface py-16 sm:py-24" aria-labelledby="cat-h">
    <div className="container-page">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <SectionHead title={<span id="cat-h">Whatever the job, there is a pro for it</span>} text="Eight service families, from quick fixes to full renovations." />
        <Button as={Link} to="/user/signup" variant="soft" iconRight={<ArrowRight size={16} aria-hidden="true" />} className="self-start sm:self-auto">
          Browse services
        </Button>
      </div>
      <ul className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {categories.map(({ name, icon: Icon, note }) => (
          <li key={name}>
            <Link
              to="/user/signup"
              className="group flex h-full items-center gap-4 rounded-card border border-line bg-bg p-4 transition-[transform,border-color,box-shadow] duration-200 ease-out-expo hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-control bg-brand-soft text-brand transition-colors group-hover:bg-brand-solid group-hover:text-on-brand">
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-display font-semibold text-ink">{name}</span>
                <span className="block text-sm text-ink-3">{note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

const HowItWorks = () => (
  <section className="py-16 sm:py-24" aria-labelledby="how-h">
    <div className="container-page grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
      <SectionHead title={<span id="how-h">Booking, without the back-and-forth</span>} text="From search to receipt, three steps. No phone tag, no guessing the price." />
      <ol className="space-y-4">
        {steps.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="flex gap-5 rounded-card border border-line bg-surface p-5 sm:p-6">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-solid font-display text-lg font-bold text-on-brand tnum" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <h3 className="flex items-center gap-2 font-display text-h3 font-semibold text-ink">
                {title} <Icon size={18} className="text-brand" aria-hidden="true" />
              </h3>
              <p className="mt-1.5 text-ink-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const Trust = () => (
  <section className="bg-ink py-16 text-bg sm:py-24" style={{ backgroundColor: "var(--ink)" }} aria-labelledby="trust-h">
    <div className="container-page">
      <div className="max-w-2xl">
        <h2 id="trust-h" className="font-display text-h1 font-bold" style={{ color: "var(--bg)" }}>
          Trust is built in, not bolted on
        </h2>
        <p className="mt-4 text-lg" style={{ color: "var(--bg)", opacity: 0.78 }}>
          Every part of the flow is designed so you know who is coming to your door and what you will pay.
        </p>
      </div>
      <ul className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2">
        {trustPoints.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-control" style={{ background: "color-mix(in oklab, var(--bg) 14%, transparent)", color: "var(--bg)" }}>
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-lg font-semibold" style={{ color: "var(--bg)" }}>{title}</h3>
              <p className="mt-1" style={{ color: "var(--bg)", opacity: 0.76 }}>{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

const Testimonials = () => (
  <section className="py-16 sm:py-24" aria-labelledby="voices-h">
    <div className="container-page">
      <SectionHead title={<span id="voices-h">What people say</span>} text="Sample feedback shown for illustration. Real, verified reviews from completed bookings appear on each provider profile." />
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {testimonials.map((t) => (
          <li key={t.name}>
            <Card as="figure" className="flex h-full flex-col">
              <Quote size={22} className="text-brand" aria-hidden="true" />
              <blockquote className="mt-3 flex-1 text-ink">{t.text}</blockquote>
              <figcaption className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                <span className="grid size-9 place-items-center rounded-full bg-surface-2 font-display text-sm font-bold text-ink-2" aria-hidden="true">
                  {t.name[0]}
                </span>
                <span className="text-sm">
                  <span className="block font-semibold text-ink">{t.name}</span>
                  <span className="block text-ink-3">{t.role}</span>
                </span>
              </figcaption>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

const ProviderCta = () => (
  <section className="container-page pb-16 sm:pb-24">
    <div className="relative overflow-hidden rounded-panel bg-brand-solid px-6 py-12 sm:px-12 sm:py-16">
      <svg className="pointer-events-none absolute -right-16 -top-16 size-80 opacity-15" viewBox="0 0 200 200" fill="none" aria-hidden="true">
        <circle cx="100" cy="100" r="60" stroke="white" strokeWidth="10" />
        <circle cx="100" cy="30" r="18" fill="white" />
        <circle cx="168" cy="100" r="18" fill="white" />
        <circle cx="100" cy="170" r="18" fill="white" />
        <circle cx="32" cy="100" r="18" fill="white" />
      </svg>
      <div className="relative max-w-2xl text-on-brand">
        <h2 className="font-display text-h1 font-bold">Skilled at what you do? Get found by people nearby.</h2>
        <p className="mt-4 text-lg text-white/85">
          List your services, set your working radius, manage bookings and invoices, and grow on reviews you have earned.
        </p>
        <ul className="mt-6 grid gap-2 text-white/90 sm:grid-cols-2">
          {["Verified profile and trust badge", "Booking and invoice management", "Wallet and payouts", "Subscription plans for growth"].map((x) => (
            <li key={x} className="flex items-center gap-2"><CheckCircle2 size={17} aria-hidden="true" /> {x}</li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/service-provider/signup"
            className="inline-flex h-[3.25rem] items-center justify-center gap-2 rounded-control bg-white px-7 font-semibold text-[#0f4a93] shadow-md transition-transform duration-200 hover:-translate-y-0.5"
          >
            Become a provider <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link
            to="/contact"
            className="inline-flex h-[3.25rem] items-center justify-center rounded-control border border-white/50 px-7 font-semibold text-white transition-colors hover:bg-white/10"
          >
            Talk to us
          </Link>
        </div>
      </div>
    </div>
  </section>
);

const Faq = () => (
  <section className="border-t border-line bg-surface py-16 sm:py-24" aria-labelledby="faq-h">
    <div className="container-page grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20">
      <SectionHead
        title={<span id="faq-h">Questions, answered</span>}
        text={
          <>
            Still unsure? <Link to="/contact" className="font-medium text-brand underline underline-offset-4">Contact our team</Link>.
          </>
        }
      />
      <div className="divide-y divide-line rounded-card border border-line bg-bg">
        {faqs.map(({ q, a }) => (
          <details key={q} className="group px-5 py-1 sm:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-display font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {q}
              <ChevronDown size={18} className="shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="pb-5 pr-6 text-ink-2">{a}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
);

/* ------------------------------ page ------------------------------ */

const Home = () => (
  <div className="w-full overflow-x-clip">
    <SEO
      title="ConnectVista - Book verified local service providers"
      description="Find and book verified plumbers, electricians, cleaners and more near you. Compare profiles, chat, and pay securely on ConnectVista."
      jsonLd={[organizationLd(), websiteLd(), faqLd(faqs)]}
    />
    <Hero />
    <Categories />
    <HowItWorks />
    <Trust />
    <Testimonials />
    <ProviderCta />
    <Faq />
  </div>
);

export default Home;
