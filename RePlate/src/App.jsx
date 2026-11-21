import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import Register from "./pages/Register.jsx";
import Login from "./pages/Login.jsx";
import BusinessDashboard from "./pages/BusinessDashboard.jsx";
import BusinessRegister from "./pages/BusinessRegister.jsx";
import VolunteerRegister from "./pages/VolunteerRegister.jsx";
import EligibilityVerification from "./pages/EligibilityVerification.jsx";
import AccessibilityPreferences from "./pages/AccessibilityPreferences.jsx";
import RecipientBrowsePage from "./pages/RecipientBrowsePage.jsx";
import { auth, db } from "./services/firebase.js";
import HomePage from "./pages/HomePage.jsx";
import Navbar from "./components/NavBar.jsx";
import "./Styles/App.css";
import AdminDashboard from "./pages/adminDashboard.jsx";
import AdminRoute from "./Routes/adminRoute.jsx";
import TextSizeControl from "./components/TextSizeControl.jsx";
import VolunteerDeliveries from "./pages/VolunteerDeliveries.jsx";
import AccountSettings from "./pages/AccountSettings.jsx";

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
      {/* US12: text size control, shown on every page */}
      <TextSizeControl />

      {page === "home" && <HomePage setPage={setPage} profile={profile} />}
      {page === "login" && <Login setPage={setPage} />}
      {page === "register" && <Register setPage={setPage} />}
      {page === "business-dashboard" && <BusinessDashboard />}
      {page === "browse" && <RecipientBrowsePage />}
      {page === "business" && <BusinessRegister setPage={setPage} />}
      {page === "volunteer" && <VolunteerRegister />}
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

      {page === "preferences" && (
        <AccessibilityPreferences userId={profile?.uid} role={profile?.role} />
      )}

      {page === "volunteer-deliveries" && (
        <VolunteerDeliveries profile={profile} />
      )}

      {page === "admin" && (
        <AdminRoute>
          <AdminDashboard />
        </AdminRoute>
      )}

      {/* Navigation Bar */}
      <Navbar page={page} setPage={setPage} profile={profile} />
    </div>
  );
}

export default App;
