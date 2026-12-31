const TIMEOUT_MS = 10_000;

const EXPECTED_HEADERS = [
  "x-content-type-options",
  "referrer-policy",
  "x-frame-options",
  "permissions-policy",
];

function parseBaseUrl(arg: string | undefined): string {
  if (!arg) {
    console.error("Usage: npm run smoke -- https://YOURDOMAIN");
    process.exit(1);
  }

  let parsed: URL;
  try {
    parsed = new URL(arg);
  } catch {
    console.error(`Invalid URL: ${arg}`);
    process.exit(1);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    console.error("URL must start with https:// or http://");
    process.exit(1);
  }

  return parsed.origin;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const baseUrl = parseBaseUrl(process.argv[2]);
  const apiUrl = `${baseUrl}/api/contact`;
  let failures = 0;

  function report(ok: boolean, label: string, detail?: string): void {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failures += 1;
  }

  console.log(`Running smoke test against ${baseUrl}\n`);

  // 1. Home page loads
  try {
    const homeRes = await fetchWithTimeout(`${baseUrl}/`, { redirect: "follow" });
    const contentType = homeRes.headers.get("content-type") ?? "";
    const body = await homeRes.text();
    const ok =
      homeRes.status === 200 &&
      contentType.toLowerCase().includes("text/html") &&
      body.includes('id="root"');
    report(ok, "Home page loads", `status=${homeRes.status}, content-type=${contentType}`);

    for (const header of EXPECTED_HEADERS) {
      const value = homeRes.headers.get(header);
      report(Boolean(value), `Header ${header}`, value ?? "missing");
    }

    const csp =
      homeRes.headers.get("content-security-policy") ??
      homeRes.headers.get("content-security-policy-report-only");
    report(
      Boolean(csp),
      "Header Content-Security-Policy (or Report-Only)",
      homeRes.headers.get("content-security-policy")
        ? "enforced"
        : homeRes.headers.get("content-security-policy-report-only")
          ? "report-only"
          : "missing",
    );
  } catch (error) {
    report(false, "Home page loads", error instanceof Error ? error.message : String(error));
  }

  // 2. GET /api/contact returns 405
  try {
    const getRes = await fetchWithTimeout(apiUrl, { method: "GET" });
    const allow = getRes.headers.get("allow");
    const cacheControl = getRes.headers.get("cache-control");
    const ok =
      getRes.status === 405 &&
      allow === "POST" &&
      cacheControl === "no-store";
    report(
      ok,
      "GET /api/contact returns 405",
      `status=${getRes.status}, allow=${allow ?? "missing"}, cache-control=${cacheControl ?? "missing"}`,
    );
  } catch (error) {
    report(
      false,
      "GET /api/contact returns 405",
      error instanceof Error ? error.message : String(error),
    );
  }

  // 3. Invalid POST /api/contact returns 400 without creating an enquiry
  try {
    const postRes = await fetchWithTimeout(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const cacheControl = postRes.headers.get("cache-control");
    let body: unknown = null;
    try {
      body = await postRes.json();
    } catch {
      body = null;
    }
    const isExpectedBody =
      typeof body === "object" &&
      body !== null &&
      "ok" in body &&
      (body as { ok?: unknown }).ok === false &&
      "error" in body &&
      (body as { error?: unknown }).error === "validation_error";
    const ok =
      postRes.status === 400 &&
      cacheControl === "no-store" &&
      isExpectedBody;
    report(
      ok,
      "Invalid POST /api/contact returns 400 (no enquiry created)",
      `status=${postRes.status}, cache-control=${cacheControl ?? "missing"}`,
    );
  } catch (error) {
    report(
      false,
      "Invalid POST /api/contact returns 400 (no enquiry created)",
      error instanceof Error ? error.message : String(error),
    );
  }

  // 4. /admin loads with noindex and security headers
  try {
    const adminRes = await fetchWithTimeout(`${baseUrl}/admin`, { redirect: "follow" });
    const contentType = adminRes.headers.get("content-type") ?? "";
    const robots = adminRes.headers.get("x-robots-tag") ?? "";
    const frame = adminRes.headers.get("x-frame-options") ?? "";
    const csp = adminRes.headers.get("content-security-policy") ?? "";
    const body = await adminRes.text();
    const ok =
      adminRes.status === 200 &&
      contentType.toLowerCase().includes("text/html") &&
      body.includes('id="root"') &&
      body.toLowerCase().includes("noindex");
    report(
      ok,
      "/admin loads with noindex",
      `status=${adminRes.status}, x-robots-tag=${robots || "missing"}, x-frame-options=${frame || "missing"}, csp=${csp ? "enforced" : "missing"}`,
    );
  } catch (error) {
    report(
      false,
      "/admin loads with noindex",
      error instanceof Error ? error.message : String(error),
    );
  }

  // 5. /api/admin/me returns 401 without a session cookie
  try {
    const meRes = await fetchWithTimeout(`${baseUrl}/api/admin/me`, { method: "GET" });
    const cacheControl = meRes.headers.get("cache-control");
    const robots = meRes.headers.get("x-robots-tag") ?? "";
    const ok =
      meRes.status === 401 &&
      cacheControl === "no-store" &&
      robots.toLowerCase().includes("noindex");
    report(
      ok,
      "GET /api/admin/me returns 401 without login",
      `status=${meRes.status}, cache-control=${cacheControl ?? "missing"}, x-robots-tag=${robots || "missing"}`,
    );
  } catch (error) {
    report(
      false,
      "GET /api/admin/me returns 401 without login",
      error instanceof Error ? error.message : String(error),
    );
  }

  console.log("");
  if (failures > 0) {
    console.error(`Smoke test failed with ${failures} failing check(s).`);
    process.exit(1);
  }
  console.log("All smoke checks passed.");
}

main().catch((error: unknown) => {
  console.error(`Smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
