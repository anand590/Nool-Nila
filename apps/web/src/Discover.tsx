import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { post, useData } from "./Commerce";
import { useAuth } from "./context/AuthContext";
import { formatInr } from "@nool-and-nila/shared";

const saved = (key: string): any[] => {
  try {
    const arr = JSON.parse(localStorage.getItem("nn_" + key) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
};
function remember(key: string, items: any[]) {
  localStorage.setItem("nn_" + key, JSON.stringify(items));
  window.dispatchEvent(new Event("nn-choices"));
}
function pick(p: any) {
  return {
    name: p.name,
    slug: p.slug,
    fabric: p.fabric,
    img: p.images[0]?.url || '/images/sarees/default.svg',
    color: p.color,
    price: p.pricePaise,
    weave: p.weave,
  };
}
const tamil = () => localStorage.getItem("nn_lang") === "ta";
export function Discover() {
  const { data: c } = useData("/shop/display"),
    { pathname } = useLocation();
  const [open, toggle] = useState(false),
    [ta, lang] = useState(tamil),
    [revision, bump] = useState(0),
    [rgb, set] = useState<number[]>([]);
  const { data: catalog } = useData("/shop/colours", open && !!rgb.length);
  const { user } = useAuth();
  const { data: reminder } = useData("/shop/reminder", !!user);
  useEffect(() => {
    const update = () => bump((v) => v + 1);
    window.addEventListener("nn-choices", update);
    return () => window.removeEventListener("nn-choices", update);
  }, []);
  useEffect(() => {
    toggle(false);
  }, [pathname]);
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--accent",
      c?.accent || "#702c3b",
    );
  }, [c]);
  async function search(file: File) {
    const b = await createImageBitmap(file),
      canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(b, 0, 0, 40, 40);
    b.close();
    const arr = ctx.getImageData(5, 5, 30, 30).data,
      avg = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < arr.length; i += 4) {
      let w =
        Math.max(arr[i], arr[i + 1], arr[i + 2]) -
        Math.min(arr[i], arr[i + 1], arr[i + 2]) +
        1;
      weight += w;
      avg.forEach((_, j) => (avg[j] += arr[i + j] * w));
    }
    set(avg.map((v) => Math.round(v / weight)));
  }
  const distance = (p: any) =>
    Math.hypot(
      ...rgb.map(
        (v, i) => v - parseInt(p.colorHex.slice(1 + i * 2, 3 + i * 2), 16),
      ),
    );
  const matches = (catalog?.items || [])
    .filter((p: any) => /^#[0-9a-f]{6}$/i.test(p.colorHex))
    .sort((a: any, b: any) => distance(a) - distance(b))
    .slice(0, 4)
    .map(pick);
  function grid(items: any[], compare = false) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {items.map((i) => (
          <div key={i.slug}>
            <Link to={"/products/" + i.slug}>
              <img
                src={i.img}
                className="h-40 w-full object-cover rounded-lg"
                alt=""
              />
              {i.name}
            </Link>
            <p>{formatInr(i.price)}</p>
            <p>
              {i.color} · {i.fabric}
            </p>
            {compare && (
              <>
                <p>{i.weave}</p>
                <button
                  className="secondary"
                  onClick={() =>
                    remember(
                      "compare",
                      items.filter((x) => x.slug !== i.slug),
                    )
                  }
                >
                  Remove
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <aside className="nn">
      {c?.banner && (
        <div
          className="p-2 text-center text-white"
          style={{ background: c.accent || "#702c3b" }}
        >
          {c.banner}
        </div>
      )}
      <div className="flex items-center flex-wrap justify-center gap-4 py-2 text-xs bg-white border-b">
        {c?.logo && <img src={c.logo} className="h-8" alt="Nool & Nila" />}
        <button
          className="secondary"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {ta ? "படத் தேடல் · ஒப்பிடு" : "Photo search · Compare"} (
          {saved("compare").length})
        </button>
        <button
          className="secondary"
          onClick={() => {
            localStorage.setItem("nn_lang", ta ? "en" : "ta");
            lang(!ta);
            window.dispatchEvent(new Event("nn-choices"));
          }}
        >
          {ta ? "English" : "தமிழ்"}
        </button>
        {ta && (
          <>
            <Link to="/shop">சேலைகள்</Link>
            <Link to="/cart">கூடை</Link>
            <Link to="/wishlist">விருப்பங்கள்</Link>
            <Link to="/account/orders">என் ஆர்டர்கள்</Link>
          </>
        )}
        {reminder?.count > 0 && pathname !== "/cart" && (
          <Link to="/cart">
            {ta ? "கூடையில் உள்ளவை" : "Still in your bag"} · {reminder.count}
          </Link>
        )}
      </div>
      {open && (
        <div className="panel max-w-5xl mx-auto" key={revision}>
          <h3>{ta ? "நிறம் மூலம் தேடுக" : "Match a colour from a photograph"}</h3>
          <p>Choose a close-up of fabric. Your photo stays on this device.</p>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              if (e.target.files?.[0])
                void search(e.target.files[0]).catch(() =>
                  alert("Choose a readable photo."),
                );
            }}
          />
          {!!rgb.length && (
            <>
              <div
                className="h-6 rounded"
                style={{ background: "rgb(" + rgb.join(",") + ")" }}
              />
              {grid(matches)}
            </>
          )}
          <h3>{ta ? "ஒப்பீடு" : "Compare sarees"}</h3>
          {saved("compare").length ? (
            grid(saved("compare"), true)
          ) : (
            <p>Choose Compare on up to four saree pages.</p>
          )}
          <h3>{ta ? "சமீபத்தில் பார்த்தவை" : "Recently viewed"}</h3>
          {grid(saved("recent"))}
          <button className="secondary" onClick={() => remember("recent", [])}>
            Clear history
          </button>
        </div>
      )}
    </aside>
  );
}
export function ProductExtras({ p }: { p: any }) {
  const { user } = useAuth(),
    { data: reviews, refetch } = useData("/shop/reviews?id=" + p.id);
  const [msg, say] = useState(""),
    [portrait, photo] = useState(""),
    [size, zoom] = useState(75),
    [x, left] = useState(12),
    [y, top] = useState(28),
    [opacity, fade] = useState(80);
  useEffect(() => {
    remember(
      "recent",
      [pick(p), ...saved("recent").filter((i) => i.slug !== p.slug)].slice(
        0,
        8,
      ),
    );
    say("");
  }, [p.id]);
  useEffect(
    () => () => {
      if (portrait) URL.revokeObjectURL(portrait);
    },
    [portrait],
  );
  async function review(input: any) {
    try {
      await post("/shop/reviews", { id: p.id, ...input });
      say(
        input.alert
          ? "We will notify you in Account settings."
          : "Review saved.",
      );
      void refetch();
    } catch (e: any) {
      say(e.message);
    }
  }
  return (
    <section className="nn panel">
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => {
            const a = saved("compare").filter((i) => i.slug !== p.slug);
            if (a.length >= 4) return say("Remove a saree from Compare first.");
            remember("compare", [...a, pick(p)]);
            say("Added. Open Compare above the product to view your choices.");
          }}
        >
          {tamil() ? "ஒப்பிடு" : "Compare"}
        </button>
        {!p.stockQuantity && (
          <button onClick={() => review({ alert: true })}>
            Notify when back in stock
          </button>
        )}
        {p.colours?.map((i: any) => (
          <Link key={i.slug} to={"/products/" + i.slug}>
            {i.color}
          </Link>
        ))}
      </div>
      {p.video && (
        <video className="max-h-96" controls preload="none" src={p.video} />
      )}
      <details>
        <summary>Virtual drape · manual photo preview</summary>
        <p>
          Use a standing portrait. Adjust the saree image over it to compare
          colours. Photos stay on this device.
        </p>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            if (e.target.files?.[0])
              photo(URL.createObjectURL(e.target.files[0]));
          }}
        />
        {portrait && (
          <>
            <div className="relative overflow-hidden max-w-sm mx-auto">
              <img src={portrait} className="w-full" alt="Your portrait" />
              <img
                src={p.images[0]?.url || '/images/sarees/default.svg'}
                alt="Drape"
                className="absolute"
                style={{
                  top: y + "%",
                  left: x + "%",
                  width: size + "%",
                  maxWidth: "none",
                  height: "78%",
                  objectFit: "cover",
                  opacity: opacity / 100,
                  clipPath:
                    "polygon(15% 0,35% 0,77% 30%,95% 100%,5% 100%,29% 36%)",
                }}
              />
            </div>
            {(
              [
                ["Width", size, zoom],
                ["Left", x, left],
                ["Top", y, top],
                ["Opacity", opacity, fade],
              ] as const
            ).map(([label, v, f]) => (
              <label key={label}>
                {label}
                <input
                  type="range"
                  min={label === "Left" ? -50 : 0}
                  max={label === "Width" ? 150 : 100}
                  value={v}
                  onChange={(e) => f(+e.target.value)}
                />
              </label>
            ))}
            <button onClick={() => photo("")}>Clear photo</button>
          </>
        )}
      </details>
      <details>
        <summary>
          {tamil() ? "மதிப்புரைகள்" : "Verified reviews"} ({reviews?.length || 0})
        </summary>
        {reviews?.map((r: any, i: number) => (
          <p key={i}>
            {"★".repeat(r.stars)} · {r.comment}
          </p>
        ))}
        {user ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void review({
                stars: Number(d.get("stars")),
                comment: d.get("comment"),
              });
            }}
          >
            <select name="stars" aria-label="Rating">
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <textarea
              name="comment"
              required
              maxLength={500}
              placeholder="Review a delivered purchase"
            />
            <button>Save review</button>
          </form>
        ) : (
          <Link to="/login">Sign in to review</Link>
        )}
      </details>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
