import RePlateLogo from "../components/RePlateLogo";
import "./HomePage.css";

const STEPS = [
  {
    number: "1",
    icon: "bi-shop",
    title: "Businesses share surplus",
    copy: "Restaurants and grocers list good surplus food instead of throwing it away.",
  },
  {
    number: "2",
    icon: "bi-basket",
    title: "Neighbours request it",
    copy: "Verified neighbours browse what's available and request it for free.",
  },
  {
    number: "3",
    icon: "bi-truck",
    title: "Collect or deliver",
    copy: "Pick the food up from the business, or a volunteer brings it over.",
  },
];

const PREVIEW_ROWS = [
  { icon: "bi-basket2-fill", label: "Surplus bread and produce", pill: "Listed" },
  { icon: "bi-hand-thumbs-up", label: "Free to request", pill: "No cost" },
  { icon: "bi-bicycle", label: "Pickup or local delivery", pill: "Community" },
];

const ROLES = [
  {
    icon: "bi-people-fill",
    title: "Community members",
    text: "Request free surplus food from businesses nearby.",
    page: "register",
  },
  {
    icon: "bi-shop",
    title: "Businesses",
    text: "List surplus food instead of letting it go to waste.",
    page: "business",
  },
  {
    icon: "bi-person-heart",
    title: "Volunteers",
    text: "Deliver food to neighbours who need it.",
    page: "volunteer",
  },
];

const YEAR = new Date().getFullYear();

// "Browse food" is only open to signed-in recipients; everyone else is sent to
// the recipient sign-up page so the link lands somewhere useful instead of
// being bounced back home by RoleRoute.
function browseTarget(profile) {
  return profile?.role === "recipient" ? "browse" : "register";
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function scrollToSection(sectionId) {
  if (typeof document === "undefined") return;

  const target = document.getElementById(sectionId);
  if (!target || typeof target.scrollIntoView !== "function") return;

  target.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });

  // US40: move keyboard and screen-reader focus to the section too,
  // not just the scroll position
  if (typeof target.focus === "function") {
    target.focus({ preventScroll: true });
  }
}

export default function HomePage({ setPage, profile }) {
  return (
    <div className="home-page">
      {/* US40: lets keyboard users jump past the navigation */}
      <a className="skip-link" href="#home-main">
        Skip to main content
      </a>

      <header className="home-nav">
        <div className="home-nav-inner">
          <RePlateLogo className="replate-logo--header" />

          <nav className="home-nav-links" aria-label="Homepage sections">
            <button type="button" onClick={() => setPage(browseTarget(profile))}>
              Browse food
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("home-how-it-works")}
            >
              How it works
            </button>
            <button type="button" onClick={() => scrollToSection("home-mission")}>
              Our mission
            </button>
          </nav>

          <div className="home-nav-actions">
            {profile ? (
              <button
                type="button"
                className="profile-icon-button"
                onClick={() => setPage("account-settings")}
                title="Account settings"
                aria-label="Account settings"
              >
                <i className="bi bi-person-circle" aria-hidden="true"></i>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="home-ghost-button"
                  onClick={() => setPage("login")}
                >
                  Log in
                </button>
                <button
                  type="button"
                  className="home-primary-button"
                  onClick={() => setPage("register")}
                >
                  Get started
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="home-main" tabIndex={-1}>
        <section className="home-hero" aria-labelledby="home-hero-title">
          <div className="home-hero-copy">
            <p className="home-eyebrow">Community food sharing</p>
            <h1 id="home-hero-title">
              Surplus food, <span className="home-hero-accent">shared</span>{" "}
              with your community
            </h1>
            <p className="home-hero-text">
              Local businesses share good food that would otherwise go to waste.
              Neighbours request what they need for free, then collect it or have
              it delivered.
            </p>
            <div className="home-hero-actions">
              <button
                type="button"
                className="home-primary-button home-primary-button--large"
                onClick={() => setPage(browseTarget(profile))}
              >
                Explore available food
              </button>
              <button
                type="button"
                className="home-card-button"
                onClick={() => setPage("register")}
              >
                Get started
              </button>
            </div>
            {/* The public lander still recruits businesses; a signed-in
                neighbour (the recipient home) is not invited to run one. */}
            {!profile && (
              <button
                type="button"
                className="home-quiet-link"
                onClick={() => setPage("business")}
              >
                I run a business
                <i className="bi bi-arrow-right" aria-hidden="true"></i>
              </button>
            )}
          </div>

          <div
            className="home-hero-art"
            aria-label="How RePlate works preview"
            role="img"
          >
            <div className="home-hero-panel">
              <span className="home-hero-badge" aria-hidden="true">
                <i className="bi bi-basket2-fill"></i>
              </span>
              <ul className="home-hero-rows">
                {PREVIEW_ROWS.map((row) => (
                  <li className="home-hero-row" key={row.label}>
                    <span className="home-hero-row-icon" aria-hidden="true">
                      <i className={`bi ${row.icon}`}></i>
                    </span>
                    <span className="home-hero-row-label">{row.label}</span>
                    <span className="home-hero-row-pill">{row.pill}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section
          className="home-section home-steps"
          id="home-how-it-works"
          aria-labelledby="home-how-title"
          tabIndex={-1}
        >
          <div className="home-section-head">
            <h2 id="home-how-title">How RePlate works</h2>
            <p>Three steps from a business's surplus to a neighbour's table.</p>
          </div>

          <ol className="home-step-list">
            {STEPS.map((step) => (
              <li className="home-step-card" key={step.number}>
                <span className="home-step-number" aria-hidden="true">
                  {step.number}
                </span>
                <span className="home-step-icon" aria-hidden="true">
                  <i className={`bi ${step.icon}`}></i>
                </span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          className="home-section home-mission"
          id="home-mission"
          aria-labelledby="home-mission-title"
          tabIndex={-1}
        >
          <div className="home-mission-copy">
            <h2 id="home-mission-title">Less waste, more belonging.</h2>
            <p>
              Good food is thrown away every day while neighbours go without.
              RePlate connects the two, so surplus becomes a meal and a reason to
              know the people nearby.
            </p>
            <ul className="home-mission-list">
              <li>
                <i className="bi bi-recycle" aria-hidden="true"></i>
                Keep good food out of the bin.
              </li>
              <li>
                <i className="bi bi-bag-heart" aria-hidden="true"></i>
                Free food for neighbours eligible for assistance.
              </li>
              <li>
                <i className="bi bi-shop" aria-hidden="true"></i>
                Surplus from local businesses stays in the community.
              </li>
            </ul>
            <p className="home-mission-note">
              RePlate is built as a community project.
            </p>
          </div>

          <div className="home-mission-card">
            <span className="home-mission-card-icon" aria-hidden="true">
              <i className="bi bi-basket"></i>
            </span>
            <h3>What we're building</h3>
            <p>
              A free, local way for businesses to pass surplus food to the people
              who need it.
            </p>
          </div>
        </section>

        {!profile && (
          <section
            className="home-section home-roles"
            aria-labelledby="home-roles-title"
          >
            <div className="home-section-head">
              <h2 id="home-roles-title">Join RePlate</h2>
              <p>Choose how you'd like to take part.</p>
            </div>

            <div className="home-role-grid">
              {ROLES.map((role) => (
                <button
                  type="button"
                  className="home-role-card"
                  key={role.title}
                  onClick={() => setPage(role.page)}
                >
                  <span className="home-role-icon" aria-hidden="true">
                    <i className={`bi ${role.icon}`}></i>
                  </span>
                  <span className="home-role-body">
                    <span className="home-role-title">{role.title}</span>
                    <span className="home-role-text">{role.text}</span>
                  </span>
                  <i
                    className="bi bi-chevron-right home-role-chevron"
                    aria-hidden="true"
                  ></i>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <div className="home-footer-brand">
            <RePlateLogo />
            <p>Sharing surplus food with the community, for free.</p>
          </div>

          <nav className="home-footer-links" aria-label="Footer">
            <button type="button" onClick={() => setPage(browseTarget(profile))}>
              Browse food
            </button>
            <button type="button" onClick={() => setPage("register")}>
              Get started
            </button>
            <button type="button" onClick={() => setPage("business")}>
              For businesses
            </button>
            <button type="button" onClick={() => setPage("login")}>
              Log in
            </button>
          </nav>

          <div className="home-footer-meta">
            <span>RePlate</span>
            <span>{YEAR}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}