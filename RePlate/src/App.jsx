import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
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

// US12: apply the user's saved text size as soon as the app starts
applyTextSize(loadSavedSize());

function App() {
  // Which page is showing: "login", "register", "food", "business", or "volunteer"
  const [page, setPage] = useState("home");
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        setProfile(null);
        return;
      }
      try {
        const profileSnapshot = await getDoc(doc(db, "users", currentUser.uid));
        setProfile(
          profileSnapshot.exists()
            ? { uid: currentUser.uid, ...profileSnapshot.data() }
            : null,
        );
      } catch {
        setProfile(null);
      }
    });
    return unsubscribe;
  }, []);

  //back Button functionality
  return (
    <div>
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
          userId={profile?.uid}
          role={profile?.role}
          setPage={setPage}
        />
      )}
      {page === "account-settings" && profile && (
        <AccountSettings profile={profile} setPage={setPage} />
      )}

      {/* US26: volunteer training, opened from Account Settings */}
      {page === "volunteer-training" && (
        <VolunteerTraining
          profile={profile}
          onComplete={() =>
            setProfile((current) => ({ ...current, trainingCompleted: true }))
          }
        />
      )}

      {page === "preferences" && (
        <AccessibilityPreferences userId={profile?.uid} role={profile?.role} />
      )}

      {page === "volunteer-deliveries" && (
        <VolunteerDeliveries profile={profile} onNavigate={setPage} />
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
      {/* Navigation Bar */}
      <Navbar page={page} setPage={setPage} profile={profile} />
    </div>
  );
}

export default App;
