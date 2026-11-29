"use client";
import { ArrowRight, Building, Search } from "lucide-react";
import { Link } from "react-router-dom";
import AuthShell from "../components/Common/AuthShell";

const options = [
  {
    to: "/user/signup",
    icon: Search,
    title: "I need a service",
    text: "Find verified professionals near you, book a slot and pay securely.",
    cta: "Get started as a seeker",
  },
  {
    to: "/service-provider/signup",
    icon: Building,
    title: "I offer a service",
    text: "Create a verified profile, receive local bookings and grow your business.",
    cta: "Join as a provider",
  },
];

export default function SignupSelection() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Choose how you want to use ConnectVista. You can't switch later, so pick the one that fits."
      seo={{ title: "Sign up", description: "Join ConnectVista as a service seeker or a service provider." }}
      back={{ to: "/", label: "Back to home" }}
      asideTitle="Join a marketplace built on verified work."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand hover:underline underline-offset-4">Log in</Link>
        </>
      }
    >
      <ul className="space-y-4">
        {options.map(({ to, icon: Icon, title, text, cta }) => (
          <li key={to}>
            <Link
              to={to}
              className="group flex gap-4 rounded-card border border-line bg-surface p-5 shadow-xs transition-[transform,border-color,box-shadow] duration-200 ease-out-expo hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-md"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-control bg-brand-soft text-brand transition-colors group-hover:bg-brand-solid group-hover:text-on-brand">
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-semibold text-ink">{title}</span>
                <span className="mt-1 block text-sm text-ink-2">{text}</span>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                  {cta}
                  <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AuthShell>
  );
}
