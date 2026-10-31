import "./HomePage.css";
 
export default function HomePage({ setPage }) {
  return (

    // RePlate Home Page: Community section, Business section, Volunteer section.
    <div className="replate-homepage">

    <div className="logo">
        <i className="bi bi-fork-knife"></i>
        <span>Re<span className="plate-text">Plate</span></span>
    </div>

    <div className="welcome-section">
        <h1> Welcome to Re<span className="plate-text">Plate</span></h1>

        <h2> Together, we can reduce food waste and help our community. </h2>

        <p> Connecting communities with surplus food for those in need and helping reduce food waste. </p>
      </div>

      <h1>How would you like to get involved?</h1>

      <div className="role-options">

        <div className="community-section" onClick={() => setPage("register")}>
            <i className= "bi bi-people-fill role-icon"></i>

          <h2>Community Members</h2>

          <p> Access available food assistance. </p>

          <h3 className="role-button"> Become a Member</h3>
        </div>

        <div className="business-section" onClick={() => setPage("business")}>
             <i className="bi bi-shop role-icon"></i>

          <h2> Businesses </h2>

          <p> List surplus food from your business. </p>

          <h3 className="role-button"> Register Business </h3>
        </div>

        <div className="volunteer-section" onClick={() => setPage("volunteer")}>
            <i className= "bi bi-person-heart role-icon"></i>


          <h2>Volunteers</h2>

          <p> Support our mission by volunteering. </p>

          <h3 className="role-button"> Become a Volunteer </h3>
        </div>

      </div>

      <div className="login-section">
        <p> Already a community member? </p>

        <button onClick={() => setPage("login")}>Log In</button>
      </div>

    </div>
  );
}



