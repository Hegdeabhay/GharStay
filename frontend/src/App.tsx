import { Link, Route, Routes } from "react-router-dom";
import Layout, { RequireLogin } from "./components/Layout";
import Admin from "./pages/Admin";
import Checkout from "./pages/Checkout";
import DirectWebsite from "./pages/DirectWebsite";
import Experiences from "./pages/Experiences";
import ForgotPassword from "./pages/ForgotPassword";
import GuestDashboard from "./pages/GuestDashboard";
import Home from "./pages/Home";
import Host from "./pages/Host";
import ListingDetail from "./pages/ListingDetail";
import LoginPage from "./pages/LoginPage";
import MyTrips from "./pages/MyTrips";
import Profile from "./pages/Profile";
import ResetPassword from "./pages/ResetPassword";
import Search from "./pages/Search";
import Signup from "./pages/Signup";
import Support from "./pages/Support";
import VerifyEmail from "./pages/VerifyEmail";
import ManagerAutomation from "./pages/manager/ManagerAutomation";
import ManagerDashboard from "./pages/manager/ManagerDashboard";
import ManagerInbox from "./pages/manager/ManagerInbox";
import ManagerOwners from "./pages/manager/ManagerOwners";
import ManagerPricing from "./pages/manager/ManagerPricing";
import ManagerWebsite from "./pages/manager/ManagerWebsite";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/search" element={<Search />} />
        <Route path="/listing/:id" element={<ListingDetail />} />
        <Route path="/checkout" element={<RequireLogin><Checkout /></RequireLogin>} />
        <Route path="/host" element={<RequireLogin><Host /></RequireLogin>} />
        <Route path="/host/dashboard" element={<RequireLogin><Host /></RequireLogin>} />
        <Route path="/my-trips" element={<RequireLogin><MyTrips /></RequireLogin>} />
        <Route path="/guest/dashboard" element={<RequireLogin><GuestDashboard /></RequireLogin>} />
        <Route path="/experiences" element={<Experiences />} />
        <Route path="/admin" element={<RequireLogin role="admin"><Admin /></RequireLogin>} />
        <Route path="/admin/dashboard" element={<RequireLogin role="admin"><Admin /></RequireLogin>} />

        <Route path="/signup" element={<Signup />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/profile" element={<RequireLogin><Profile /></RequireLogin>} />
        <Route path="/support" element={<RequireLogin><Support /></RequireLogin>} />

        <Route path="/manager/dashboard" element={<RequireLogin role={["property_manager", "admin"]}><ManagerDashboard /></RequireLogin>} />
        <Route path="/manager/inbox" element={<RequireLogin role={["property_manager", "admin"]}><ManagerInbox /></RequireLogin>} />
        <Route path="/manager/pricing" element={<RequireLogin role={["property_manager", "admin"]}><ManagerPricing /></RequireLogin>} />
        <Route path="/manager/automation" element={<RequireLogin role={["property_manager", "admin"]}><ManagerAutomation /></RequireLogin>} />
        <Route path="/manager/owners" element={<RequireLogin role={["property_manager", "admin"]}><ManagerOwners /></RequireLogin>} />
        <Route path="/manager/website" element={<RequireLogin role={["property_manager", "admin"]}><ManagerWebsite /></RequireLogin>} />
        <Route path="/direct/:slug" element={<DirectWebsite />} />

        <Route path="*" element={<p className="p-16 text-center">Page not found. <Link to="/" className="underline">Go home</Link></p>} />
      </Routes>
    </Layout>
  );
}
