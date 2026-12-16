"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");

const scryptAsync = promisify(scrypt);
const root = __dirname;
const assetRoot = path.resolve(root, "assets");
const port = Number(process.env.PORT) || 8080;
const isProduction = process.env.NODE_ENV === "production";
const userEmail = String(process.env.AUTH_EMAIL || "gcont@jornada.com").trim().toLowerCase();
const allowedHosts = new Set(String(process.env.APP_ALLOWED_HOSTS || (isProduction ? "" : "localhost,127.0.0.1,[::1]"))
  .split(",").map((host) => host.trim().toLowerCase()).filter(Boolean));
const sessionCookieName = isProduction ? "__Host-planeja_session" : "planeja_session_dev";
const sessionDuration = 12 * 60 * 60 * 1000;
const rememberDuration = 30 * 24 * 60 * 60 * 1000;
const rateLimitWindow = 15 * 60 * 1000;
const rateLimitMax = 5;
const sessions = new Map();
const failedLogins = new Map();

const protectedPages = new Set(["/", "/index.html", "/atual", "/atual/", "/atual/index.html"]);
const protectedAssets = new Set(["/app.js", "/styles.css", "/auth-client.js"]);
const publicFiles = new Map([
  ["/login.html", "login.html"],
  ["/login.css", "login.css"],
  ["/login.js", "login.js"],
  ["/login-config.js", "login-config.js"]
]);
const appFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/atual", "atual/index.html"],
  ["/atual/", "atual/index.html"],
  ["/atual/index.html", "atual/index.html"],
  ["/app.js", "app.js"],
  ["/styles.css", "styles.css"],
  ["/auth-client.js", "auth-client.js"]
]);
const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
  [".pdf", "application/pdf"]
]);

function secureRequest(req) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return Boolean(req.socket.encrypted) || forwardedProto === "https";
}

function requestHost(req) {
  try { return new URL(`http://${req.headers.host || ""}`).hostname.toLowerCase(); }
  catch (_) { return ""; }
}

function hostAllowed(req) {
  const host = requestHost(req);
  return host && allowedHosts.has(host);
}

function setSecurityHeaders(res, req) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  if (isProduction && secureRequest(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
}

function sendJson(res, status, value, extraHeaders = {}) {
  const body = value == null ? "" : JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

function sendEmpty(res, status, extraHeaders = {}) {
  res.writeHead(status, { "Cache-Control": "no-store", ...extraHeaders });
  res.end();
}

function sendRedirect(res, location) {
  res.writeHead(302, { Location: location, "Cache-Control": "no-store" });
  res.end();
}

function safeNextPath(value) {
  if (typeof value !== "string") return "/";
  try {
    const url = new URL(value, "https://planejaescala.invalid");
    if (url.origin !== "https://planejaescala.invalid") return "/";
    const pathAndQuery = `${url.pathname}${url.search}`;
    return protectedPages.has(url.pathname) ? pathAndQuery : "/";
  } catch (_) {
    return "/";
  }
}

function loginLocation(nextPath) {
  return `/login.html?next=${encodeURIComponent(safeNextPath(nextPath))}`;
}

function sameOriginMutation(req) {
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !req.headers.host) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.host.toLowerCase() !== String(req.headers.host).toLowerCase()) return false;
    if (isProduction) return parsed.protocol === "https:" && secureRequest(req);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_) {
    return false;
  }
}

async function readJson(req, maxBytes = 8192) {
  if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
    const error = new Error("unsupported_content_type");
    error.status = 415;
    throw error;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      req.resume();
      const error = new Error("body_too_large");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid_json_object");
    return parsed;
  } catch (_) {
    const error = new Error("invalid_json");
    error.status = 400;
    throw error;
  }
}

function cookieValue(req, name) {
  const header = String(req.headers.cookie || "");
  for (const item of header.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    if (item.slice(0, separator).trim() === name) return item.slice(separator + 1).trim();
  }
  return "";
}

function activeSession(req) {
  const token = cookieValue(req, sessionCookieName);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { ...session, token };
}

function sessionCookie(token, maxAgeSeconds) {
  const attributes = [`${sessionCookieName}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (isProduction) attributes.push("Secure");
  if (Number.isFinite(maxAgeSeconds)) attributes.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`);
  return attributes.join("; ");
}

function clearSessionCookie() {
  const attributes = [`${sessionCookieName}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT"];
  if (isProduction) attributes.push("Secure");
  return attributes.join("; ");
}

function clientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return (forwarded || req.socket.remoteAddress || "unknown").slice(0, 96);
}

function rateLimitState(key) {
  const record = failedLogins.get(key);
  if (!record) return null;
  if (record.resetAt <= Date.now()) {
    failedLogins.delete(key);
    return null;
  }
  if (record.count < rateLimitMax) return null;
  return Math.max(1, Math.ceil((record.resetAt - Date.now()) / 1000));
}

function recordFailedLogin(key) {
  const now = Date.now();
  let record = failedLogins.get(key);
  if (!record || record.resetAt <= now) record = { count: 0, resetAt: now + rateLimitWindow };
  record.count += 1;
  failedLogins.set(key, record);
  if (failedLogins.size > 10000) {
    for (const [oldKey, oldRecord] of failedLogins) {
      if (oldRecord.resetAt <= now || failedLogins.size > 9000) failedLogins.delete(oldKey);
    }
  }
}

async function serveFile(res, req, relativePath, noStore) {
  const fullPath = path.resolve(root, relativePath);
  if (!fullPath.startsWith(root + path.sep)) return sendEmpty(res, 404);
  let content;
  try { content = await fs.readFile(fullPath); }
  catch (_) { return sendEmpty(res, 404); }
  const headers = {
    "Content-Type": mimeTypes.get(path.extname(fullPath).toLowerCase()) || "application/octet-stream",
    "Content-Length": content.length,
    "Cache-Control": noStore ? "no-store" : "public, max-age=300"
  };
  res.writeHead(200, headers);
  if (req.method === "HEAD") res.end();
  else res.end(content);
}

async function serveAsset(res, req, pathname) {
  if (!pathname.startsWith("/assets/")) return sendEmpty(res, 404);
  const requested = path.resolve(assetRoot, pathname.slice("/assets/".length));
  if (!requested.startsWith(assetRoot + path.sep)) return sendEmpty(res, 404);
  const relativePath = path.relative(root, requested);
  return serveFile(res, req, relativePath, false);
}

function requireSameOrigin(req, res) {
  if (!sameOriginMutation(req)) {
    sendJson(res, 403, { error: "forbidden" });
    return false;
  }
  if (isProduction && !secureRequest(req)) {
    sendJson(res, 403, { error: "https_required" });
    return false;
  }
  return true;
}

async function createHandler(passwordHash, passwordSalt) {
  return async function handle(req, res) {
    setSecurityHeaders(res, req);
    const host = requestHost(req);
    if (!host || !allowedHosts.has(host)) return sendEmpty(res, 421);
    if (isProduction && !secureRequest(req)) return sendEmpty(res, 426, { "Upgrade": "TLS/1.2, HTTP/1.1" });

    let url;
    try { url = new URL(req.url, `http://${req.headers.host}`); }
    catch (_) { return sendEmpty(res, 400); }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch (_) { return sendEmpty(res, 400); }
    const method = req.method || "GET";

    if (pathname === "/healthz" && (method === "GET" || method === "HEAD")) {
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === "/api/auth/session" && method === "GET") {
      const session = activeSession(req);
      if (!session) return sendJson(res, 401, { authenticated: false });
      return sendJson(res, 200, { authenticated: true, email: session.email });
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      if (!requireSameOrigin(req, res)) return;
      const ip = clientIp(req);
      const retryAfter = rateLimitState(ip);
      if (retryAfter) return sendJson(res, 429, { error: "too_many_attempts" }, { "Retry-After": String(retryAfter) });

      let payload;
      try { payload = await readJson(req); }
      catch (error) { return sendJson(res, error.status || 400, { error: error.status === 413 ? "payload_too_large" : "invalid_request" }); }
      const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
      const password = typeof payload.password === "string" && payload.password.length <= 1024 ? payload.password : "";
      let candidateHash;
      try { candidateHash = await scryptAsync(password, passwordSalt, passwordHash.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); }
      catch (_) { return sendJson(res, 500, { error: "auth_unavailable" }); }
      const hashMatches = timingSafeEqual(candidateHash, passwordHash);
      if (email !== userEmail || !hashMatches) {
        recordFailedLogin(ip);
        return sendJson(res, 401, { error: "invalid_credentials" });
      }

      failedLogins.delete(ip);
      const token = randomBytes(32).toString("base64url");
      const rememberMe = payload.rememberMe === true;
      const lifetime = rememberMe ? rememberDuration : sessionDuration;
      const expiresAt = Date.now() + lifetime;
      sessions.set(token, { email: userEmail, expiresAt });
      const headers = { "Set-Cookie": sessionCookie(token, rememberMe ? lifetime / 1000 : undefined) };
      return sendJson(res, 200, { authenticated: true }, headers);
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      if (!requireSameOrigin(req, res)) return;
      try { await readJson(req); }
      catch (error) { return sendJson(res, error.status || 400, { error: "invalid_request" }); }
      const session = activeSession(req);
      if (session) sessions.delete(session.token);
      return sendEmpty(res, 204, { "Set-Cookie": clearSessionCookie() });
    }

    if (pathname === "/api/auth/password-reset" && method === "POST") {
      if (!requireSameOrigin(req, res)) return;
      return sendJson(res, 503, { error: "password_reset_unavailable" });
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "not_found" });
    }

    if (method !== "GET" && method !== "HEAD") return sendEmpty(res, 405, { Allow: "GET, HEAD" });

    if (pathname === "/login.html") {
      const session = activeSession(req);
      if (session) return sendRedirect(res, safeNextPath(url.searchParams.get("next") || "/"));
      return serveFile(res, req, "login.html", true);
    }

    if (protectedPages.has(pathname)) {
      const session = activeSession(req);
      if (!session) return sendRedirect(res, loginLocation(`${pathname}${url.search}`));
      return serveFile(res, req, appFiles.get(pathname), true);
    }

    if (protectedAssets.has(pathname)) {
      if (!activeSession(req)) return sendEmpty(res, 401);
      return serveFile(res, req, appFiles.get(pathname), false);
    }

    if (publicFiles.has(pathname)) return serveFile(res, req, publicFiles.get(pathname), true);
    if (pathname.startsWith("/assets/")) return serveAsset(res, req, pathname);
    return sendEmpty(res, 404);
  };
}

async function start() {
  const password = process.env.AUTH_PASSWORD;
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("AUTH_PASSWORD must be configured as a private environment variable before the service starts.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) {
    throw new Error("AUTH_EMAIL must contain a valid email address.");
  }
  if (isProduction && allowedHosts.size === 0) {
    throw new Error("APP_ALLOWED_HOSTS must list the production domain before the service starts.");
  }

  const passwordSalt = randomBytes(16);
  const passwordHash = await scryptAsync(password, passwordSalt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  delete process.env.AUTH_PASSWORD;
  const handler = await createHandler(passwordHash, passwordSalt);
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: "internal_error" });
      else res.destroy();
    });
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`Planeja Escala auth server listening on ${port}`);
  });
  server.on("error", (error) => {
    console.error(`Server error: ${error.code || "unknown"}`);
    process.exitCode = 1;
  });
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
  process.on("SIGINT", () => server.close(() => process.exit(0)));
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
