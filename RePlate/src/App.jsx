import { useState } from "react";
import Register from "./register.jsx";
import Login from "./Login";
import FoodListingsPage from "./pages/FoodListingsPage";
import BusinessRegister from "./pages/BusinessRegister";
import VolunteerRegister from "./pages/VolunteerRegister";
import HomePage from "./pages/HomePage";
import "./App.css";

function App() {
  // Which page is showing: "login", "register", "food", "business", or "volunteer"
  const [page, setPage] = useState("home");
  //back Button functionality
  return (
    <div>
      {page !== "home" && (
        <button onClick={() => setPage("home")}>Back to Home</button>
      )}

      {page === "home" && <HomePage setPage={setPage} />}
      {page === "login" && <Login />}
      {page === "register" && <Register />}
      {page === "food" && <FoodListingsPage />}
      {page === "business" && <BusinessRegister />}
      {page === "volunteer" && <VolunteerRegister />}

{/*Nav Bar */}
      <nav className= "bottom-nav">
        <button onClick={() => setPage("home")}>
          <i className ="bi bi-house"></i>
          Home
        </button>

        <button onClick={() => setPage("food")}>
          <i className="bi bi-basket"></i>
          Food Listings
        </button>
      </nav>
    </div>
  );
}

export default App;