import { useState } from "react";
import { Home, RefreshCw, Mail, ShieldAlert } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import resources from "../../resources";
import StatusPage from "../../components/Common/StatusPage";
import { Badge, Button } from "../../components/ui";

export default function ErrorPage() {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const navigate = useNavigate();
  const { isAuthenticated, user, isSeeker, isProvider, profile } = useAuth();

  const handleHomeClick = (e) => {
    e.preventDefault();

    if (isAuthenticated) {
      // Redirect based on user role AND verification status
      if (isSeeker) {
        navigate("/user/home");
      } else if (isProvider) {
        // Check if provider is verified
        if (profile?.isVerified) {
          navigate("/service-provider/dashboard");
        } else {
          navigate("/service-provider/verify");
        }
      } else if (user?.role === "admin") {
        navigate("/admin/dashboard");
      } else {
        navigate("/");
      }
    } else {
      navigate("/");
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      window.location.reload();
    }, 1000);
  };

  const unverifiedProvider = user?.role === "provider" && !profile?.isVerified;

  return (
    <StatusPage
      code="404"
      title="We can't find that page"
      text="The page you're looking for doesn't exist or may have moved."
      image={{ src: resources.ErrorIllustration.src, alt: "", width: 800, height: 640 }}
    >
      {isAuthenticated && (
        <div className="mb-6 flex flex-wrap gap-2">
          <Badge tone={unverifiedProvider ? "warning" : "brand"} dot>
            Logged in as {user?.role}
            {unverifiedProvider && " (unverified)"}
          </Badge>
          {unverifiedProvider && (
            <Badge tone="danger" icon={<ShieldAlert size={12} aria-hidden="true" />}>
              Account verification required
            </Badge>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button as="a" href="/" onClick={handleHomeClick} size="lg" iconLeft={<Home size={18} aria-hidden="true" />}>
          {isAuthenticated ? "Go to my dashboard" : "Go to home"}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          onClick={handleRefresh}
          loading={isRefreshing}
          iconLeft={<RefreshCw size={18} aria-hidden="true" />}
        >
          Try again
        </Button>
      </div>

      {isAuthenticated && (
        <div className="mt-6 flex flex-wrap gap-2">
          {isSeeker && (
            <>
              <Button as={Link} to="/user/profile" variant="ghost" size="sm">My profile</Button>
              <Button as={Link} to="/user/services" variant="ghost" size="sm">Browse services</Button>
            </>
          )}
          {isProvider && (
            <>
              <Button as={Link} to="/service-provider/profile" variant="ghost" size="sm">My profile</Button>
              {profile?.isVerified ? (
                <Button as={Link} to="/service-provider/bookings" variant="ghost" size="sm">View bookings</Button>
              ) : (
                <Button as={Link} to="/service-provider/verify" variant="soft" size="sm">Complete verification</Button>
              )}
            </>
          )}
        </div>
      )}

      <p className="mt-8 text-sm text-ink-3">
        Think this is a mistake?{" "}
        <Link to="/contact" className="inline-flex items-center gap-1 font-medium text-brand underline underline-offset-4">
          <Mail size={14} aria-hidden="true" /> Contact support
        </Link>
      </p>
    </StatusPage>
  );
}
