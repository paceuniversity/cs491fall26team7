import { useState } from "react";
import Register from "./register.jsx";
import Login from "./Login";
import "./App.css";

function App() {
  const [showLogin, setShowLogin] = useState(true);

  return (
    <div>
      <h1>Food Assistance App</h1>

      <button onClick={() => setShowLogin(true)}>Login</button>

      <button onClick={() => setShowLogin(false)}>Register</button>

      {showLogin ? <Login /> : <Register />}
    </div>
  );
}

export default App;
