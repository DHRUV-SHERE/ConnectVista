import { Outlet } from 'react-router-dom';
import UserAccountSidebar from '../components/User/UserAccountSidebar';
import PageTransitionLoader from '../components/PageTransitionLoader';

const UserAccountLayout = () => (
  <div className="container-page py-6 sm:py-8">
    <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
      <UserAccountSidebar />
      <div className="min-w-0 flex-1">
        <PageTransitionLoader>
          <Outlet />
        </PageTransitionLoader>
      </div>
    </div>
  </div>
);

export default UserAccountLayout;
