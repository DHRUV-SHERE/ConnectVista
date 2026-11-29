"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import resources from "../../resources";
import StatusPage from "../../components/Common/StatusPage";
import { Badge, Button } from "../../components/ui";

export default function UnauthorizedPage() {
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Redirect to login page
          window.location.href = "/login";
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <StatusPage
      code="401"
      tone="danger"
      title="Please log in to continue"
      text="You need to be logged in to access this page."
      image={{ src: resources.UnauthorizedIllustration.src, alt: "", width: 740, height: 740 }}
    >
      <Badge tone="warning" icon={<Clock size={12} aria-hidden="true" />} role="status" className="mb-6">
        Redirecting to login in <span className="tnum">{countdown}</span> seconds
      </Badge>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button as={Link} to="/login" size="lg" iconRight={<ArrowRight size={18} aria-hidden="true" />}>
          Log in now
        </Button>
        <Button as={Link} to="/" variant="secondary" size="lg">
          Go to home
        </Button>
      </div>
      <p className="mt-8 text-sm text-ink-3">
        Don't have an account?{" "}
        <Link to="/signup" className="font-medium text-brand underline underline-offset-4">
          Create one here
        </Link>
      </p>
    </StatusPage>
  );
}
