import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Spinner } from "./ui";

/**
 * Short, unobtrusive route transition: a brief spinner (kept very short so
 * navigation feels instant), then the page fades in. Honors reduced motion
 * via the global media query in index.css.
 */
const PageTransitionLoader = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const location = useLocation();

  useEffect(() => {
    setLoading(true);
    const timeout = setTimeout(() => setLoading(false), 160);
    return () => clearTimeout(timeout);
  }, [location.pathname]);

  return loading ? (
    <div className="grid min-h-[60vh] place-items-center text-brand">
      <Spinner size="lg" label="Loading page" />
    </div>
  ) : (
    <div className="animate-fade">{children}</div>
  );
};

export default PageTransitionLoader;
