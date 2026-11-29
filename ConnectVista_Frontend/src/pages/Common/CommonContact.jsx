"use client";
import { Link } from "react-router-dom";
import { MapPin, Phone, Mail, Clock, Send } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { contactService } from "../../services/contactService";
import SEO, { organizationLd } from "../../components/SEO";
import PageHero from "../../components/Common/PageHero";
import { Button, Card, Input, Textarea } from "../../components/ui";

const methods = [
  { icon: MapPin, title: "Address", lines: ["Naroda, Ahmedabad", "Gujarat - 382330, India"] },
  { icon: Phone, title: "Phone", lines: ["+91 93168 46548"], href: "tel:+919316846548" },
  { icon: Mail, title: "Email", lines: ["support.connectvista@gmail.com"], href: "mailto:support.connectvista@gmail.com" },
  { icon: Clock, title: "Business hours", lines: ["Monday - Saturday: 9AM - 6PM", "Sunday: Closed"] },
];

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "",
    message: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const set = (key) => (e) => setFormData({ ...formData, [key]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const response = await contactService.submitContact({
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        subject: formData.subject,
        message: formData.message,
      });

      if (response.success) {
        toast.success(response.message);
        setFormData({ name: "", email: "", phone: "", subject: "", message: "" });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to submit form. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full overflow-x-clip">
      <SEO
        title="Contact ConnectVista"
        description="Questions about bookings, verification or your account? Contact the ConnectVista team by form, phone or email."
        jsonLd={organizationLd()}
      />
      <PageHero
        title="Get in touch"
        description="Questions about a booking, verification or your account? Send us a message and we will get back to you."
      />

      <section className="py-12 sm:py-20">
        <div className="container-page grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:gap-14">
          <Card padding="lg" as="section" aria-labelledby="form-h">
            <h2 id="form-h" className="font-display text-h2 font-bold text-ink">Send us a message</h2>
            <form onSubmit={handleSubmit} className="mt-6 grid gap-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Full name" required type="text" autoComplete="name" placeholder="Your full name" value={formData.name} onChange={set("name")} />
                <Input label="Email" required type="email" autoComplete="email" placeholder="you@example.com" value={formData.email} onChange={set("email")} />
              </div>
              <Input label="Phone (optional)" type="tel" autoComplete="tel" placeholder="+91 ..." value={formData.phone} onChange={set("phone")} />
              <Input label="Subject" required type="text" placeholder="What is this regarding?" value={formData.subject} onChange={set("subject")} />
              <Textarea label="Message" required rows={6} placeholder="Tell us how we can help" value={formData.message} onChange={set("message")} />
              <div>
                <Button type="submit" size="lg" loading={isSubmitting} iconLeft={<Send size={17} aria-hidden="true" />}>
                  {isSubmitting ? "Sending..." : "Send message"}
                </Button>
              </div>
            </form>
          </Card>

          <aside aria-label="Contact details" className="space-y-6">
            <ul className="space-y-5">
              {methods.map(({ icon: Icon, title, lines, href }) => (
                <li key={title} className="flex gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display font-semibold text-ink">{title}</h3>
                    {lines.map((l) => (
                      <p key={l} className="text-ink-2 break-words">
                        {href ? <a href={href} className="hover:text-brand hover:underline underline-offset-4">{l}</a> : l}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p className="rounded-card bg-surface-2 p-4 text-sm text-ink-2">
              Looking for answers fast? Find common questions and answers on our{" "}
              <Link to="/" className="font-medium text-brand underline underline-offset-4">home page</Link>.
            </p>
          </aside>
        </div>
      </section>

      <section className="container-page pb-16 sm:pb-24" aria-labelledby="loc-h">
        <h2 id="loc-h" className="font-display text-h2 font-bold text-ink">Find us</h2>
        <p className="mt-2 text-ink-2">Based in Ahmedabad, serving communities across Gujarat and beyond.</p>
        <div className="mt-6 overflow-hidden rounded-card border border-line shadow-sm">
          <iframe
            title="ConnectVista location in Naroda, Ahmedabad"
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d14683.057508209224!2d72.64323279689985!3d23.069098406749877!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x395e86d301d564e9%3A0x4a614a618d618d60!2sNaroda%2C%20Ahmedabad%2C%20Gujarat!5e0!3m2!1sen!2sin!4v1760263733341!5m2!1sen!2sin"
            className="block h-80 w-full border-0 sm:h-[26rem]"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </section>
    </div>
  );
}
