// The hand-off card: the current leg, ready to open in a real driving app.
// Nothing here routes anything; it only builds the links the two stores' maps
// understand and marks the one this device prefers.

import {
  buildAppleMapsUrl,
  buildGoogleMapsUrl,
  preferredProvider,
} from "../domain/navLinks";
import "./NavigateWithCard.css";

export default function NavigateWithCard({
  destination,
  origin = null,
  label = "",
}) {
  const preferred = preferredProvider();

  const google = buildGoogleMapsUrl({ origin, destination });
  const apple = buildAppleMapsUrl({ origin, destination });

  const providers = [
    {
      id: "google",
      name: "Google Maps",
      href: google,
      hrefLabel: "Open this trip in Google Maps",
    },
    {
      id: "apple",
      name: "Apple Maps",
      href: apple,
      hrefLabel: "Open this trip in Apple Maps",
    },
  ].sort((first, second) =>
    first.id === preferred ? -1 : second.id === preferred ? 1 : 0,
  );

  const usable = providers.some((provider) => provider.href);
  const destinationText = label || destination?.label || "";
  const address = typeof destination?.address === "string"
    ? destination.address.trim()
    : "";

  return (
    <section className="navigate-with" aria-labelledby="navigate-with-title">
      <h2 id="navigate-with-title" className="navigate-with-title">
        Navigate with
      </h2>

      <p className="navigate-with-destination">
        <i className="bi bi-geo-alt-fill" aria-hidden="true"></i>
        <span>{destinationText || address || "Destination not set"}</span>
      </p>

      {usable ? (
        <>
          <div className="navigate-with-actions">
            {providers.map((provider) =>
              provider.href ? (
                <a
                  key={provider.id}
                  className="navigate-with-link"
                  href={provider.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={provider.hrefLabel}
                >
                  <i
                    className="bi bi-box-arrow-up-right"
                    aria-hidden="true"
                  ></i>
                  {provider.name}
                  {provider.id === preferred && (
                    <span className="navigate-with-suggested">Suggested</span>
                  )}
                </a>
              ) : null,
            )}
          </div>
          <p className="navigate-with-help">
            Opens your maps app with this trip already filled in.
          </p>
        </>
      ) : (
        <p className="navigate-with-unavailable" role="status">
          <i className="bi bi-info-circle" aria-hidden="true"></i>
          This stop has no address or coordinates to navigate to yet.
        </p>
      )}
    </section>
  );
}
