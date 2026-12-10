import { useNavigate } from "react-router-dom";
import { AuthTabs } from "../components/LoginModal";
import { roleHome, useApp } from "../lib/app";

export default function LoginPage() {
  const { setUser } = useApp();
  const navigate = useNavigate();

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold text-forest">Log in to GharStay</h1>
        <p className="text-xs text-ink/70">Sign in to access your Guest, Host, or Admin dashboard.</p>
        <AuthTabs
          onSuccess={(u) => {
            setUser(u);
            navigate(roleHome(u.role));
          }}
        />
      </div>
    </div>
  );
}
