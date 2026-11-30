import { Navigate } from "react-router-dom";

/** The dashboard lives on the home screen; keep old /user/dashboard links working. */
const UserDashboard = () => <Navigate to="/user/home" replace />;

export default UserDashboard;
