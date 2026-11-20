import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import TextSizeControl from "../components/TextSizeControl";
import "./AccountSettings.css";

export default function AccountSettings({ profile, setPage }) {
  const handleLogout = async () => {
    try {
      await signOut(auth);
      setPage("home");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <div className="account-settings-page">
      <div className="account-settings-card">
        <div className="account-avatar">
          <i className="bi bi-person-circle"></i>
        </div>

        <h1>Account Settings</h1>
        <p>Manage your RePlate account.</p>

        <div className="account-info">
          <label>Name</label>
          <p>{profile?.name || "Not provided"}</p>

          <label>Email</label>
          <p>{auth.currentUser?.email || "Not available"}</p>

          <label>Account Type</label>
          <p>{profile?.role || "Not available"}</p>
        </div>

        {/* US12: adjustable text size */}
        <div className="account-display">
          <h2>Display</h2>
          <TextSizeControl />
        </div>

        <button className="account-logout-button" onClick={handleLogout}>
          <i className="bi bi-box-arrow-right"></i>
          Log Out
        </button>
      </div>
    </div>
  );
}