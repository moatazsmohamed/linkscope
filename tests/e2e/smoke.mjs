/**
 * End-to-end smoke test against a running server.
 * Run in CI after `next start`: node tests/e2e/smoke.mjs http://localhost:3000
 */
const base = process.argv[2] ?? "http://localhost:3000";
let cookie = "";
const results = [];

function check(name, condition, extra = "") {
  results.push({ name, ok: Boolean(condition) });
  if (!condition) {
    console.error(`FAIL ${name} ${extra}`);
    process.exitCode = 1;
  } else {
    console.log(`ok   ${name}`);
  }
}

async function call(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    redirect: "manual",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(init.headers ?? {}),
    },
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, body, headers: response.headers };
}

const email = `smoke-${Date.now()}@linkscope.test`;
const password = "SmokeTest1234!";

const health = await call("/api/v1/health");
check("health endpoint is up", health.status === 200, `status=${health.status}`);
check("health reports the database", health.body?.db === "ok", `db=${health.body?.db}`);

// Regression: Vercel's cron scheduler calls these with GET. A POST-only handler
// answered 405 in production, so the sweep never ran.
const cronUnauthorized = await call("/api/cron/health");
check(
  "cron endpoint answers GET (401 without the secret, not 405)",
  cronUnauthorized.status === 401,
  `status=${cronUnauthorized.status}`,
);

const registered = await call("/api/v1/auth/register", {
  method: "POST",
  body: JSON.stringify({ name: "Smoke", email, password }),
});
check("register returns 201", registered.status === 201, `status=${registered.status}`);
check("session cookie set", cookie.startsWith("ls_session="));

const me = await call("/api/v1/me");
check("me returns the new account", me.status === 200 && me.body?.data?.email === email);

const created = await call("/api/v1/links", {
  method: "POST",
  body: JSON.stringify({ url: "https://example.com", tags: ["smoke"] }),
});
check("create link returns 201", created.status === 201, `status=${created.status}`);
const slug = created.body?.data?.slug;
check("link has a slug", typeof slug === "string" && slug.length >= 5);

const blocked = await call("/api/v1/links", {
  method: "POST",
  body: JSON.stringify({ url: "http://169.254.169.254/latest/meta-data/" }),
});
check("metadata endpoint refused", blocked.status === 422, `status=${blocked.status}`);
check("refusal names the reason", blocked.body?.error?.code === "URL_NOT_ALLOWED");

const redirect = await call(`/s/${slug}`);
check("short link redirects", redirect.status === 302, `status=${redirect.status}`);
check("redirect points at the destination", redirect.headers.get("location") === "https://example.com/");
check(
  "redirect is not cacheable",
  (redirect.headers.get("cache-control") ?? "").includes("no-store"),
);

const analytics = await call("/api/v1/analytics/overview?range=7d");
check(
  "click was recorded",
  analytics.status === 200 && (analytics.body?.data?.clicks ?? 0) >= 1,
);

const qr = await call(`/api/v1/links/${created.body?.data?.id}/qr?format=svg`);
check("qr endpoint returns an image", qr.status === 200);

const loggedOut = await call("/api/v1/auth/logout", { method: "POST" });
check("logout returns 204", loggedOut.status === 204);
const afterLogout = await call("/api/v1/me");
check("me is unauthenticated after logout", afterLogout.status === 401);

const missing = await call("/s/doesnotexist");
check("unknown slug returns 404", missing.status === 404);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
