import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ManagerNav from "../../components/ManagerNav";
import { api } from "../../lib/api";

interface WebsiteInfo {
  slug: string;
  brand_name: string;
  url: string;
  local_path: string;
  listings_count?: number;
}

export default function ManagerWebsite() {
  const [info, setInfo] = useState<WebsiteInfo | null>(null);
  const [slug, setSlug] = useState("");
  const [brandName, setBrandName] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<WebsiteInfo>("/manager/website")
      .then((res) => {
        setInfo(res);
        setSlug(res.slug || "jaipur-stays");
        setBrandName(res.brand_name || "");
      })
      .catch((e) => setError(e.message));
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await api<WebsiteInfo>("/manager/website", {
        body: { slug: slug.trim().toLowerCase(), brand_name: brandName },
      });
      setInfo({ ...info, ...res });
      setMsg("Direct booking website published!");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ManagerNav title="One-Click Direct Booking Website">
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}
      {msg && <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}

      <div className="grid gap-6 md:grid-cols-2">
        <form onSubmit={save} className="card space-y-4">
          <h2 className="text-xl font-bold text-forest">Configure Your Branded Site</h2>
          <p className="text-xs text-ink/70">
            Zero platform commission when guests book directly through your manager website.
          </p>
          <div>
            <label className="block text-xs font-bold">Brand / Agency Name</label>
            <input
              className="input mt-1"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. Jaipur Stays & Heritage Villas"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold">Website Slug</label>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-xs text-ink/60">manager.gharstay.in/</span>
              <input
                className="input flex-1"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                pattern="[a-z0-9-]{3,80}"
                required
              />
            </div>
          </div>
          <button className="btn w-full">Publish Direct Booking Website</button>
        </form>

        {info && (
          <div className="card space-y-4 bg-cream">
            <span className="badge bg-green-100 text-green-800">0% Commission Direct Channel</span>
            <h2 className="text-2xl font-bold text-forest">{info.brand_name}</h2>
            <p className="rounded-xl border border-sand bg-white p-3 font-mono text-sm text-forest">
              https://{info.url}
            </p>
            <p className="text-xs text-ink/70">
              Preview your live direct booking storefront right now:
            </p>
            <Link to={info.local_path} className="btn w-full">
              Open Live Direct Website ({info.local_path})
            </Link>
          </div>
        )}
      </div>
    </ManagerNav>
  );
}
