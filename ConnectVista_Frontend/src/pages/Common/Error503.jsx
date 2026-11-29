import { Link } from "react-router-dom";
import { Home, RefreshCw, Mail } from "lucide-react";
import StatusPage from "../../components/Common/StatusPage";
import { Button } from "../../components/ui";

export default function Error503() {
  return (
    <StatusPage
      code="503"
      title="We'll be right back"
      text="ConnectVista is temporarily unavailable, likely for maintenance. Please check again shortly."
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button onClick={() => window.location.reload()} size="lg" iconLeft={<RefreshCw size={18} aria-hidden="true" />}>
          Check again
        </Button>
        <Button as={Link} to="/" variant="secondary" size="lg" iconLeft={<Home size={18} aria-hidden="true" />}>
          Go to home
        </Button>
      </div>
      <p className="mt-8 text-sm text-ink-3">
        Need urgent help?{" "}
        <Link to="/contact" className="inline-flex items-center gap-1 font-medium text-brand underline underline-offset-4">
          <Mail size={14} aria-hidden="true" /> Contact us
        </Link>
      </p>
    </StatusPage>
  );
}
