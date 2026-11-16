import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import Register from "./register.jsx";
import Login from "./Login";
import BusinessDashboard from "./pages/BusinessDashboard.jsx";
import BusinessRegister from "./pages/BusinessRegister";
import VolunteerRegister from "./pages/VolunteerRegister";
import EligibilityVerification from "./pages/EligibilityVerification";
import AccessibilityPreferences from "./pages/AccessibilityPreferences";
import RecipientBrowsePage from "./pages/RecipientBrowsePage";
import { auth, db } from "./firebase";
import HomePage from "./pages/HomePage";
import "./App.css";
import AdminDashboard from "./adminDashboard";
import AdminRoute from "./adminRoute";
import TextSizeControl from "./components/TextSizeControl";
import VolunteerDeliveries from "./pages/VolunteerDeliveries";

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

      {page !== "home" && (
        <button onClick={() => setPage("home")}>Back to Home</button>
      )}

      {page === "home" && <HomePage setPage={setPage} />}
      {page === "login" && <Login setPage={setPage} />}
      {page === "register" && <Register setPage={setPage} />}
      {page === "business-dashboard" && <BusinessDashboard />}
      {page === "browse" && <RecipientBrowsePage />}
      {page === "business" && <BusinessRegister setPage = {setPage} />}
      {page === "volunteer" && <VolunteerRegister />}
      {page === "eligibility" && (<EligibilityVerification userId={profile?.uid} role={profile?.role} setPage = {setPage} />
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

      {/*Nav Bar */}
      <nav className="bottom-nav">
        <button onClick={() => setPage("home")}>
          <i className="bi bi-house"></i>
          Home
        </button>

        <button onClick={() => setPage("business-dashboard")}>
          <i className="bi bi-basket"></i>
          Food Listings
        </button>

        <button onClick={() => setPage("browse")}>
          <i className="bi bi-search"></i>
          Browse Food
        </button>

        <button onClick={() => setPage("eligibility")}>
          <i className="bi bi-person-check"></i>
          Eligibility Verification
        </button>

        <button onClick={() => setPage("preferences")}>
          <i className="bi bi-universal-access"></i>
          Accessibility Preferences
        </button>

        {profile?.role === "volunteer" && (
          <button onClick={() => setPage("volunteer-deliveries")}>
            <i className="bi bi-bicycle"></i>
            Volunteer Deliveries
          </button>
        )}
      </nav>
    </div>
  );
}

export default App;