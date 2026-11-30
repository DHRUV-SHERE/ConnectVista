import SEO from "../../components/SEO";
import SupportRequests from "../ServiceProvider/ServiceProviderSupportRequests";

/** Customer help desk: same ticket flow as providers; tickets land in the admin Support inbox. */
export default function UserSupport() {
  return (
    <div className="container-page max-w-5xl py-6 sm:py-10">
      <SEO title="Support" noindex />
      <SupportRequests />
    </div>
  );
}
