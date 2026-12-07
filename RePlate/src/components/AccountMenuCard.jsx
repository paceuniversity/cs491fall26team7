import { useEffect, useId, useRef } from "react";
import "./AccountMenuCard.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Centered account card: a dialog that reuses the Account Settings card look so
 * the homepage account page and the business account menu feel like one thing.
 */
export default function AccountMenuCard({
  title,
  subtitle = "",
  avatarIcon = "bi-person-circle",
  children,
  onClose,
  footer = null,
}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    dialog?.focus({ preventScroll: true });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll(FOCUSABLE_SELECTOR),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (opener && typeof opener.focus === "function") {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div className="account-menu-overlay">
      <button
        type="button"
        className="account-menu-backdrop"
        aria-label="Close account menu"
        tabIndex={-1}
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        className="account-menu-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <button
          type="button"
          className="account-menu-close"
          aria-label="Close"
          onClick={onClose}
        >
          <i className="bi bi-x-lg" aria-hidden="true"></i>
        </button>

        <div className="account-menu-avatar" aria-hidden="true">
          <i className={`bi ${avatarIcon}`}></i>
        </div>

        <h2 id={titleId} className="account-menu-title">
          {title}
        </h2>
        {subtitle && <p className="account-menu-subtitle">{subtitle}</p>}

        <div className="account-menu-body">{children}</div>

        {footer && <div className="account-menu-footer">{footer}</div>}
      </div>
    </div>
  );
}
