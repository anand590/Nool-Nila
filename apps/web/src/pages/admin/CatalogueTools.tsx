import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { post } from "../../Commerce";
export function cutout(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas,
    img = ctx.getImageData(0, 0, w, h),
    d = img.data;
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let n = 0;
  function add(i: number) {
    if (seen[i]) return;
    seen[i] = 1;
    const j = i * 4;
    if (Math.hypot(d[j] - d[0], d[j + 1] - d[1], d[j + 2] - d[2]) < 44) {
      d[j + 3] = 0;
      queue[n++] = i;
    }
  }
  for (let x = 0; x < w; x++) {
    add(x);
    add(w * (h - 1) + x);
  }
  for (let y = 0; y < h; y++) {
    add(y * w);
    add(y * w + w - 1);
  }
  for (let k = 0; k < n; k++) {
    const i = queue[k];
    if (i % w) add(i - 1);
    if (i % w < w - 1) add(i + 1);
    if (i >= w) add(i - w);
    if (i < w * (h - 1)) add(i + w);
  }
  ctx.putImageData(img, 0, 0);
}
export async function describe(fields: string[]) {
  const model = (window as any).LanguageModel;
  if (model && (await model.availability()) === "available") {
    const session = await model.create();
    try {
      return await session.prompt(
        "Write two concise boutique sentences describing only these saree details. No additional claims. " +
          JSON.stringify(fields),
      );
    } finally {
      session.destroy();
    }
  }
  const [name, fabric, weave, zari, color] = fields;
  return (
    name +
    " pairs " +
    color +
    " " +
    fabric +
    " with " +
    zari +
    ". The " +
    weave +
    " brings texture to the drape."
  );
}
export function Label({ product: p }: { product: any }) {
  return (
    <button
      className="underline text-xs"
      onClick={async () => {
        const copy = document.createElement("div");
        copy.className = "print-copy";
        copy.textContent = p.name + " · ₹" + p.pricePaise / 100;
        const svg = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        try {
          const barcode = (await import("jsbarcode")).default;
          barcode(svg, p.sku, { width: 1.5, height: 50 });
          copy.append(svg);
        } catch {
          copy.append(" · " + p.sku);
        }
        const qr = document.getElementById("qr-" + p.id);
        if (qr) copy.append(qr.cloneNode(true));
        document.body.append(copy);
        try {
          window.print();
        } finally {
          copy.remove();
        }
      }}
    >
      Label
      <span hidden>
        <QRCodeSVG
          id={"qr-" + p.id}
          value={location.origin + "/products/" + p.slug}
          size={120}
        />
      </span>
    </button>
  );
}
const cols = "name,sku,category,fabric,weave,zari,color,price,stock,image";
export function ImportPanel({
  categories,
  onDone,
  scan,
}: {
  categories: any[];
  onDone: () => void;
  scan: (s: string) => void;
}) {
  const [rows, set] = useState<any[]>([]),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  async function read(file: File) {
    set([]);
    say("");
    try {
      if (file.size > 2500000) throw Error("Maximum file size is 2.5 MB");
      const matrix: any[][] = file.name.endsWith(".xlsx")
        ? await (await import("read-excel-file/browser")).readSheet(file)
        : (await import("papaparse")).default.parse<any[]>(await file.text(), {
            skipEmptyLines: true,
          }).data;
      if (
        matrix.shift()?.join(",").trim() !== cols ||
        !matrix.length ||
        matrix.length > 300
      )
        throw Error("Use the template headers and 1–300 rows.");
      set(
        matrix.map(
          (
            [
              name,
              sku,
              category,
              fabric,
              weave,
              zariType,
              color,
              price,
              stock,
              image,
            ],
            i,
          ) => {
            const categoryId = categories.find(
              (c) => c.name === category || c.slug === category,
            )?.id;
            if (
              !categoryId ||
              ![name, sku, fabric, weave, zariType, color, image].every((x) =>
                String(x ?? "").trim(),
              ) ||
              !(Number(price) > 0) ||
              stock == null ||
              !Number.isInteger(+stock) ||
              +stock < 0
            )
              throw Error("Check details on row " + (i + 2));
            return {
              name: String(name),
              sku: String(sku),
              categoryId,
              fabric,
              weave,
              zariType,
              color,
              slug: (name + "-" + sku)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, ""),
              pricePaise: Math.round(+price * 100),
              stockQuantity: +stock,
              images: [{ url: image }],
              stage: "draft",
              description: name + " · " + color + " " + fabric,
              occasion: "Festive",
              washCare: "Check care label",
            };
          },
        ),
      );
    } catch (e: any) {
      say(e.message);
    }
  }
  async function save() {
    lock(true);
    let n = 0;
    try {
      for (const row of rows) {
        say("Importing " + row.sku);
        await post("/admin/products", row);
        n++;
      }
      say(n + " drafts created.");
    } catch (e: any) {
      say(n + " created. Stopped at " + rows[n].sku + " · " + e.message);
    } finally {
      lock(false);
      set(rows.slice(n));
      onDone();
    }
  }
  return (
    <details className="panel">
      <summary>Excel import & barcode lookup</summary>
      <p>
        Use a category name exactly as shown in Categories. Price is in rupees.
        Imports create drafts only. Review the care and occasion fields before
        publishing.
      </p>
      <a
        download="sarees.csv"
        href={"data:text/csv;charset=utf-8," + encodeURIComponent(cols + "\n")}
      >
        Download CSV template
      </a>
      <input
        type="file"
        accept=".xlsx,.csv"
        disabled={busy}
        onChange={(e) => {
          if (e.target.files?.length) void read(e.target.files[0]);
        }}
      />
      {!!rows.length && (
        <button disabled={busy} onClick={save}>
          Import {rows.length} drafts
        </button>
      )}
      <label>
        Scan a barcode or QR from a photograph
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const url = URL.createObjectURL(file);
            try {
              const { BrowserMultiFormatReader } =
                await import("@zxing/browser");
              const result = (
                await new BrowserMultiFormatReader().decodeFromImageUrl(url)
              ).getText();
              scan(result.split("/products/").pop() || result);
              say("Code read.");
            } catch {
              say("No readable code. Try a clearer photo.");
            } finally {
              URL.revokeObjectURL(url);
            }
          }}
        />
      </label>
      <p role="status">{msg}</p>
    </details>
  );
}
