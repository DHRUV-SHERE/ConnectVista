import { Link } from "react-router-dom";
import { Eye, Target, HeartHandshake, Award, Shield, Zap, ArrowRight } from "lucide-react";
import SEO, { organizationLd } from "../../components/SEO";
import PageHero from "../../components/Common/PageHero";
import { Button, Card } from "../../components/ui";
import resources from "../../resources";

const values = [
  { title: "Community first", icon: HeartHandshake, description: "We build strong communities by connecting neighbours with trusted providers." },
  { title: "Empowerment", icon: Zap, description: "We help local businesses grow and reach more customers in their own area." },
  { title: "Quality service", icon: Award, description: "Verified providers and genuine reviews from completed bookings keep quality visible." },
  { title: "Transparency", icon: Shield, description: "Clear pricing, honest reviews and open communication for everyone involved." },
];

export default function AboutPage() {
  return (
    <div className="w-full overflow-x-clip">
      <SEO
        title="About ConnectVista"
        description="ConnectVista bridges local service providers and the communities they serve with verified profiles, honest reviews and secure payments."
        jsonLd={organizationLd()}
      />
      <PageHero
        title="Building bridges between local providers and the communities they serve"
        description="ConnectVista is a service marketplace made to make good local work easier to find, and easier to trust."
      />

      <section className="py-16 sm:py-24">
        <div className="container-page grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-20">
          <div>
            <h2 className="font-display text-h2 font-bold text-ink">Our story</h2>
            <div className="mt-5 space-y-4 text-lg leading-relaxed text-ink-2 max-w-prose">
              <p>
                ConnectVista began with a simple observation: finding reliable local services was
                harder than it should be, while talented professionals struggled to reach customers
                in their own neighbourhoods.
              </p>
              <p>
                We are building a platform that fixes both sides: verified provider profiles and
                honest reviews for people booking help, and fair visibility, bookings and invoicing
                tools for the people doing the work.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Card>
              <Target className="text-brand" size={26} aria-hidden="true" />
              <h3 className="mt-3 font-display text-h3 font-semibold text-ink">Our mission</h3>
              <p className="mt-2 text-ink-2">
                To empower communities with seamless, trusted connections between service providers
                and customers, supporting local economies through transparent, reliable matching.
              </p>
            </Card>
            <Card>
              <Eye className="text-brand" size={26} aria-hidden="true" />
              <h3 className="mt-3 font-display text-h3 font-semibold text-ink">Our vision</h3>
              <p className="mt-2 text-ink-2">
                A world where every community has instant access to high-quality local services, and
                every local business can thrive in its own neighbourhood.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-surface py-16 sm:py-24" aria-labelledby="values-h">
        <div className="container-page">
          <h2 id="values-h" className="font-display text-h2 font-bold text-ink">What we stand by</h2>
          <dl className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {values.map(({ title, icon: Icon, description }) => (
              <div key={title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                  <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <dt className="font-display text-lg font-semibold text-ink">{title}</dt>
                  <dd className="mt-1 text-ink-2">{description}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="py-16 sm:py-24" aria-labelledby="built-h">
        <div className="container-page grid items-center gap-10 md:grid-cols-[auto_1fr] md:gap-16">
          <img
            src={resources.FounderImage.src}
            alt="Dhruv Shere, creator of ConnectVista"
            width="735"
            height="735"
            loading="lazy"
            decoding="async"
            className="mx-auto size-56 rounded-panel border border-line bg-surface-2 object-cover shadow-md sm:size-64"
          />
          <div className="max-w-2xl">
            <h2 id="built-h" className="font-display text-h2 font-bold text-ink">Built with purpose</h2>
            <p className="mt-4 text-lg leading-relaxed text-ink-2">
              ConnectVista is a full-stack project built on the MERN stack to solve a real
              community problem: connecting people with dependable local help.
            </p>
            <p className="mt-3 text-lg leading-relaxed text-ink-2">
              It was created by Dhruv Shere, a B.Tech IT student at Ganpat University, combining
              academic learning with hands-on development.
            </p>
            <p className="mt-5 font-display text-lg font-semibold text-ink">Dhruv Shere</p>
            <p className="text-sm text-ink-3">Full-stack developer</p>
          </div>
        </div>
      </section>

      <section className="container-page pb-16 sm:pb-24">
        <div className="flex flex-col items-start justify-between gap-6 rounded-panel border border-line bg-brand-soft p-8 sm:flex-row sm:items-center sm:p-10">
          <div>
            <h2 className="font-display text-h2 font-bold text-ink">Ready to try it?</h2>
            <p className="mt-1.5 text-ink-2">Create a free account in under a minute.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button as={Link} to="/user/signup" iconRight={<ArrowRight size={16} aria-hidden="true" />}>Find a service</Button>
            <Button as={Link} to="/service-provider/signup" variant="secondary">Become a provider</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
