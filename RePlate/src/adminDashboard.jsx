import { useState, useEffect } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase";
import VolunteerApproval from "./pages/VolunteerApproval";
import ManualEligibilityReview from "./pages/ManualEligibilityReview";

function AdminDashboard() {
  const [users, setUsers] = useState([]);

  useEffect(() => {
    async function fetchUsers() {
      try {
        const snapshot = await getDocs(collection(db, "users"));

        const userList = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        setUsers(userList);
      } catch (error) {
        console.error("Error fetching users:", error);
      }
    }

    fetchUsers();
  }, []);

  return (
    <div className="admin-dashboard">
      <h1>RePlate Admin Dashboard</h1>

      {/* US24: Volunteer Approval */}
      <VolunteerApproval />

      {/* US23: Manual Eligibility Review */}
      <ManualEligibilityReview />

      {/* US25: User Accounts */}
      <h2>User Accounts</h2>

      {users.map((user) => (
        <div key={user.id}>
          <p>Name: {user.name}</p>
          <p>Email: {user.email}</p>
          <p>Role: {user.role}</p>
        </div>
      ))}
    </div>
  );
}

export default AdminDashboard;
