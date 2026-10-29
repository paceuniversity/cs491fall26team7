import { useState } from "react";
import Register from "./register.jsx";
import Login from "./Login";
import FoodListingsPage from "./pages/FoodListingsPage";
import BusinessRegister from "./pages/BusinessRegister";
import VolunteerRegister from "./pages/VolunteerRegister";
import "./App.css";

function App() {
  // Which page is showing: "login", "register", "food", "business", or "volunteer"
  const [page, setPage] = useState("login");

  return (
    <div>
      <h1>Food Assistance App</h1>

      <nav aria-label="Main">
        <button onClick={() => setPage("login")}>Login</button>
        <button onClick={() => setPage("register")}>Register</button>
        <button onClick={() => setPage("food")}>Food Listings</button>
        <button onClick={() => setPage("business")}>Business Sign Up</button>
        <button onClick={() => setPage("volunteer")}>Volunteer Sign Up</button>
      </nav>

      {page === "login" && <Login />}
      {page === "register" && <Register />}
      {page === "food" && <FoodListingsPage />}
      {page === "business" && <BusinessRegister />}
      {page === "volunteer" && <VolunteerRegister />}
    </div>
  );
}

export default App;