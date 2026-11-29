import { Link } from "react-router-dom";
import { Home, RefreshCw, Mail } from "lucide-react";
import StatusPage from "../../components/Common/StatusPage";
import { Button } from "../../components/ui";

export default function Error500() {
  const handleRefresh = () => {
    window.location.reload();
  };

  return (
    <StatusPage
      code="500"
      tone="danger"
      title="Something went wrong on our side"
      text="We hit an unexpected error. Our team has been notified. Please try again in a moment."
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button onClick={handleRefresh} size="lg" iconLeft={<RefreshCw size={18} aria-hidden="true" />}>
          Try again
        </Button>
        <Button as={Link} to="/" variant="secondary" size="lg" iconLeft={<Home size={18} aria-hidden="true" />}>
          Go to home
        </Button>
      </div>
      <p className="mt-8 text-sm text-ink-3">
        Problem persists?{" "}
        <Link to="/contact" className="inline-flex items-center gap-1 font-medium text-brand underline underline-offset-4">
          <Mail size={14} aria-hidden="true" /> Contact support
        </Link>
      </p>
      <p className="mt-6 text-xs text-ink-3 tnum">
        Error 500 &middot; {new Date().toLocaleString()} &middot; Please include this timestamp if you report it.
      </p>
    </StatusPage>
  );
}
