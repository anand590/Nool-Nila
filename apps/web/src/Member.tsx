import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useData, post } from "./Commerce";
import { useAuth } from "./context/AuthContext";
export function Member() {
  const { user } = useAuth(),
    { data: factor, refetch } = useData("/account/factor"),
    { data: r } = useData("/shop/rewards");
  const [seed, set] = useState(""),
    [msg, say] = useState(""),
    [recovery, show] = useState("");
  return (
    <div className="nn grid gap-4">
      {r?.enabled && (
        <div className="panel">
          <h3>{r.points} loyalty points</h3>
          <p>
            Earn 1 point per ₹100 on paid deliveries and 10 for a friend’s first
            qualifying delivery. Each point is worth ₹1 at checkout.
          </p>
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(location.origin + "/register?ref=" + user?.id)
                .then(() => say("Referral link copied."))
            }
          >
            Copy my referral link
          </button>
        </div>
      )}
      <section className="panel">
        <h3>Two-step login</h3>
        {factor && !factor.active && !seed && (
          <button
            onClick={async () => {
              const { Secret } = await import("otpauth");
              set(new Secret({ size: 20 }).base32);
            }}
          >
            Set up authenticator
          </button>
        )}
        {seed && (
          <>
            <p>
              Scan in your authenticator app. Enabling signs out other devices.
            </p>
            <QRCodeSVG
              size={210}
              marginSize={4}
              value={
                "otpauth://totp/Nool%20Nila:" +
                encodeURIComponent(user?.email || "") +
                "?issuer=Nool%20Nila&secret=" +
                seed
              }
            />
          </>
        )}
        {recovery && (
          <div className="break-all">
            <strong>
              Save this one-time recovery code privately. Using it disables
              two-step login.
            </strong>
            <p>{recovery}</p>
            <button onClick={() => show("")}>Saved</button>
          </div>
        )}
        {(factor?.active || seed) && (
          <form
            className="grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              try {
                const result = await post("/account/factor", {
                  ...Object.fromEntries(new FormData(form)),
                  secret: seed,
                  action: factor.active ? "disable" : "enable",
                });
                set("");
                show(result.recovery || "");
                form.reset();
                say("Security settings updated.");
                await refetch();
              } catch (err: any) {
                say(err.message);
              }
            }}
          >
            <label>
              Current password
              <input
                required
                name="password"
                type="password"
                autoComplete="current-password"
              />
            </label>
            <label>
              Six-digit authenticator code
              <input required name="code" inputMode="numeric" maxLength={6} />
            </label>
            <button>
              {factor.active
                ? "Disable two-step login"
                : "Enable two-step login"}
            </button>
          </form>
        )}
        <p role="status">{msg}</p>
      </section>
    </div>
  );
}
