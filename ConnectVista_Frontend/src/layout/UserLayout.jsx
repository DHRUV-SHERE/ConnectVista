import { Outlet } from "react-router-dom";
import UserNavbar from "../components/User/UserNavbar";
import Footer from "../components/User/AppFooter";
import PageTransitionLoader from "../components/PageTransitionLoader";

const Layout = () => {
  return (
    <div className="flex min-h-screen w-full flex-col bg-bg text-ink">
      <a href="#main" className="sr-only-focusable fixed left-3 top-3 z-[100] rounded-control bg-brand-solid px-4 py-2 font-semibold text-on-brand">
        Skip to content
      </a>
      <UserNavbar />
      <main id="main" tabIndex={-1} className="flex-grow outline-none">
        <PageTransitionLoader>
          <Outlet />
        </PageTransitionLoader>
      </main>
      <div className="pb-16 lg:pb-0">
        <Footer />
      </div>
    </div>
  );
};
export default Layout;
