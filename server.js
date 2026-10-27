const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DERIV = "https://api.derivws.com";

app.use(express.json({ limit: "16kb" }));

function bearer(req, res) {
  const h = req.headers.authorization || "";
  if (!/^Bearer\s+\S+/.test(h)) {
    res.status(401).json({ error: "missing_bearer" });
    return null;
  }
  return h;
}

async function pass(res, url, method, auth, body) {
  try {
    const headers = {
      Authorization: auth,
      Accept: "application/json"
    };
    const opts = { method: method, headers: headers, redirect: "manual" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body && typeof body === "object" ? body : {});
    }

    const r = await fetch(url, opts);
    const ct = (r.headers.get("content-type") || "").toLowerCase();
    const loc = r.headers.get("location") || "";
    const text = await r.text();

    console.log("upstream", method, url.replace(/otp=[^&]+/gi, "otp=***"), r.status, ct);

    if (r.status >= 300 && r.status < 400) {
      return res.status(502).json({
        error: "upstream_redirect",
        status: r.status,
        content_type: ct,
        location_host: loc.split("/").slice(0, 3).join("/")
      });
    }

    if (!ct.includes("json")) {
      return res.status(502).json({
        error: "upstream_not_json",
        status: r.status,
        content_type: ct,
        body_start: text.slice(0, 80)
      });
    }

    res.status(r.status).type("application/json").send(text || "{}");
  } catch (e) {
    res.status(502).json({ error: "upstream_failed", message: e.message });
  }
}

app.get("/proxy/accounts", (req, res) => {
  const auth = bearer(req, res);
  if (!auth) return;
  pass(res, DERIV + "/trading/v1/options/accounts", "GET", auth);
});

app.post("/proxy/accounts/:id/otp", (req, res) => {
  const auth = bearer(req, res);
  if (!auth) return;
  const id = req.params.id || "";
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(id)) {
    return res.status(400).json({ error: "bad_account_id" });
  }
  pass(
    res,
    DERIV + "/trading/v1/options/accounts/" + encodeURIComponent(id) + "/otp",
    "POST",
    auth,
    req.body && typeof req.body === "object" ? req.body : {}
  );
});

app.use(express.static(__dirname));

app.get("*", (req, res) => {
  if (req.path.indexOf("/proxy") === 0) {
    return res.status(404).json({ error: "proxy_not_found" });
  }
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => console.log("ok", PORT));
