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
import AccountSettings from "./pages/AccountSettings";
import ForgotPassword from "./pages/ForgotPassword";
import VolunteerTraining from "./pages/VolunteerTraining";
import { applyTextSize, loadSavedSize } from "./components/textSize";
import ReportIssue from "./pages/ReportIssue";
import RoleRoute from "./components/RoleRoute";
import RecipientMessages from "./pages/RecipientMessages";

// US12: apply the user's saved text size as soon as the app starts
applyTextSize(loadSavedSize());

function App() {
  // Which page is showing: "login", "register", "food", "business", or "volunteer"
  const [page, setPage] = useState("home");
  const [profile, setProfile] = useState(null);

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

  return (
    <div>
      <RoleRoute profile={profile} page={page} setPage={setPage}>
        {page === "home" && <HomePage setPage={setPage} profile={profile} />}

        {page === "login" && <Login setPage={setPage} />}

        {page === "register" && <Register setPage={setPage} />}

        {page === "business-dashboard" && (
          <BusinessDashboard onNavigate={setPage} />
        )}

        {page === "browse" && (
          <RecipientBrowsePage profile={profile} onNavigate={setPage} />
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
          <VolunteerDeliveries profile={profile} onNavigate={setPage} />
        )}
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
      <Navbar page={page} setPage={setPage} profile={profile} />
    </div>
  );
}

export default App;
