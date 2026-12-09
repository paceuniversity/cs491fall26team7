import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import Register from "./Register.jsx";
import Login from "./Login";
import BusinessDashboard from "./pages/BusinessDashboard.jsx";
import BusinessRegister from "./pages/BusinessRegister";
import VolunteerRegister from "./pages/VolunteerRegister";
import EligibilityVerification from "./pages/EligibilityVerification";
import AccessibilityPreferences from "./pages/AccessibilityPreferences";
import RecipientBrowsePage from "./pages/RecipientBrowsePage";
import { auth, db } from "./firebase";
import HomePage from "./pages/HomePage";
import Navbar from "./NavBar";
import "./App.css";
import AdminDashboard from "./adminDashboard";
import AdminRoute from "./adminRoute";
import VolunteerDeliveries from "./pages/VolunteerDeliveries";
import VolunteerNavigationPage from "./pages/VolunteerNavigationPage";
import AccountSettings from "./pages/AccountSettings";
import ForgotPassword from "./pages/ForgotPassword";
import VolunteerTraining from "./pages/VolunteerTraining";
import { applyTextSize, loadSavedSize } from "./components/textSize";
import ReportIssue from "./pages/ReportIssue";
import MyRequestsPage from "./pages/MyRequestsPage";
import RoleRoute from "./components/RoleRoute";
import RecipientMessages from "./pages/RecipientMessages";
import { subscribeBusinessRequests } from "./services/requestService";

// US12: apply the user's saved text size as soon as the app starts
applyTextSize(loadSavedSize());

function App() {
  // Which page is showing: "login", "register", "food", "business", or "volunteer"
  const [page, setPage] = useState("home");
  const [profile, setProfile] = useState(null);
  // Which delivery the navigation page should open on. Set by the "Open
  // navigation" action on a delivery card; the page falls back to the first
  // active delivery when this is empty or already finished.
  const [navigationDeliveryId, setNavigationDeliveryId] = useState("");

  function openNavigation(deliveryId = "") {
    setNavigationDeliveryId(deliveryId);
    setPage("volunteer-navigation");
  }

  // The profile is live: an admin approving eligibility, a saved address or a
  // profile edit reaches every page without a re-login.
  useEffect(() => {
    let unsubscribeProfile = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!currentUser) {
        setProfile(null);
        return;
      }

      unsubscribeProfile = onSnapshot(
        doc(db, "users", currentUser.uid),
        (profileSnapshot) => {
          setProfile(
            profileSnapshot.exists()
              ? { ...profileSnapshot.data(), uid: currentUser.uid }
              : null,
          );
        },
        () => setProfile(null),
      );
    });

    return () => {
      if (unsubscribeProfile) unsubscribeProfile();
      unsubscribeAuth();
    };
  }, []);

  // Live pending-order count for the bottom-nav badge. Only a business has
  // incoming orders, so nothing is subscribed for any other role.
  //
  // The raw rows are kept (rather than just the number) so the badge can be
  // derived during render: that way a role switch away from business drops the
  // badge to zero on the spot, with no setState-in-an-effect reset. The uid the
  // rows came from is stored with them, so a different business never briefly
  // inherits the previous account's count.
  const [pendingOrders, setPendingOrders] = useState({
    businessId: null,
    rows: [],
  });
  const businessUid = profile?.role === "business" ? profile?.uid : null;

  useEffect(() => {
    if (!businessUid) return undefined;

    const unsubscribe = subscribeBusinessRequests(
      businessUid,
      (next) => {
        setPendingOrders({
          businessId: businessUid,
          rows: Array.isArray(next) ? next : [],
        });
      },
      // The badge is a convenience only: if the listener fails, keep whatever
      // count we already had rather than breaking the page.
      () => {},
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [businessUid]);

  const pendingOrderCount =
    businessUid && pendingOrders.businessId === businessUid
      ? pendingOrders.rows.filter((request) => request.status === "pending")
          .length
      : 0;

  return (
    <div>
      <RoleRoute profile={profile} page={page} setPage={setPage}>
        {page === "home" && <HomePage setPage={setPage} profile={profile} />}

        {page === "login" && <Login setPage={setPage} />}

        {page === "register" && <Register setPage={setPage} />}

        {page === "business-dashboard" && (
          <BusinessDashboard onNavigate={setPage} mode="orders" />
        )}

        {page === "business-listings" && (
          <BusinessDashboard onNavigate={setPage} mode="listings" />
        )}

        {page === "browse" && (
          <RecipientBrowsePage profile={profile} onNavigate={setPage} />
        )}

        {page === "my-requests" && (
          <MyRequestsPage profile={profile} onNavigate={setPage} />
        )}

        {page === "business" && <BusinessRegister setPage={setPage} />}

        {page === "volunteer" && <VolunteerRegister setPage={setPage} />}

        {page === "forgot-password" && <ForgotPassword setPage={setPage} />}

        {page === "eligibility" && (
          <EligibilityVerification
            profile={profile}
            userId={profile?.uid}
            role={profile?.role}
            setPage={setPage}
          />
        )}

        {page === "account-settings" && profile && (
          <AccountSettings profile={profile} setPage={setPage} />
        )}

        {/* US26: Volunteer Training */}
        {page === "volunteer-training" && (
          <VolunteerTraining
            profile={profile}
            onComplete={() =>
              setProfile((current) => ({
                ...current,
                trainingCompleted: true,
              }))
            }
          />
        )}

        {page === "preferences" && (
          <AccessibilityPreferences
            userId={profile?.uid}
            role={profile?.role}
          />
        )}

        {page === "volunteer-deliveries" && (
          <VolunteerDeliveries
            profile={profile}
            onNavigate={setPage}
            onOpenNavigation={openNavigation}
          />
        )}

        {page === "volunteer-navigation" && (
          <VolunteerNavigationPage
            profile={profile}
            onNavigate={setPage}
            focusDeliveryId={navigationDeliveryId}
          />
        )}

        {/* From main: the recipient's delivery messages page. */}
        {page === "delivery-messages" && (
          <RecipientMessages profile={profile} setPage={setPage} />
        )}

        {page === "admin" && (
          <AdminRoute>
            <AdminDashboard setPage={setPage} />
          </AdminRoute>
        )}

        {/* US29: Report Delivery or Food Issues */}
        {page === "report-issue" && (
          <ReportIssue profile={profile} setPage={setPage} />
        )}
      </RoleRoute>

      {/* Navigation Bar */}
      <Navbar
        page={page}
        setPage={setPage}
        profile={profile}
        badges={{ "business-dashboard": pendingOrderCount }}
      />
    </div>
  );
}

export default App;
