import "./RePlateLogo.css";

export default function RePlateLogo({ className = "" }) {
  return (
    <div className={className ? `replate-logo ${className}` : "replate-logo"}>
      <span>Re</span><span>Plate</span>
    </div>
  );
}
