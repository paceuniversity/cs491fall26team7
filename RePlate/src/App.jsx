import { useState } from "react";
import Register from "./register.jsx";
import Login from "./Login";
import FoodListingsPage from './pages/FoodListingsPage';
import "./App.css";

function App() {
  const [showLogin, setShowLogin] = useState(true);
  const [showFoodListings, setShowFoodListings] = useState(false);

  return (
    <div>
      <h1>Food Assistance App</h1>

      <button onClick={() => {setShowLogin(true);setShowFoodListings(false);}}>Login</button>

      <button onClick={() => {setShowLogin(false);setShowFoodListings(false);}}>Register</button>

      <button onClick={() => {setShowFoodListings(true);setShowLogin(false);}}>Food Listings</button>


      {showFoodListings ? (<FoodListingsPage />) : (
        showLogin ? (<Login /> ) : (<Register />)
      )}
    </div>
  );
}

export default App;


