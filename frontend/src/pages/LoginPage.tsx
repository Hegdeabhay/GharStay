import { useNavigate } from "react-router-dom";
import { AuthTabs } from "../components/LoginModal";
import { useApp } from "../lib/app";

export default function LoginPage() {
  const { setUser } = useApp();
  const navigate = useNavigate();

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold text-forest">Log in to GharStay</h1>
        <AuthTabs
          onSuccess={(u) => {
            setUser(u);
            navigate(u.role === "property_manager" ? "/manager/dashboard" : "/");
          }}
        />
      </div>
    </div>
  );
}
