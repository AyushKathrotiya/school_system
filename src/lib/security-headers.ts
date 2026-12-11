/**
 * Security headers for every response (SEC-04), applied in next.config.ts.
 *
 * CSP notes: Next.js streams inline bootstrap scripts, so script-src needs 'unsafe-inline' (nonces would
 * force every page to render dynamically and lose partial prerendering). The policy still blocks scripts
 * from any other site, framing by other sites, plugins, and form posts elsewhere. Razorpay (fees, on hold),
 * YouTube (study videos) and Google Maps (contact page) are the only outside hosts allowed.
 */
export function contentSecurityPolicy(production: boolean) {
  const d: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com", ...(production ? [] : ["'unsafe-eval'"])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https://i.ytimg.com"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com", ...(production ? [] : ["ws:"])],
    "frame-src": ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://api.razorpay.com", "https://checkout.razorpay.com", "https://www.google.com"],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "media-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const parts = Object.entries(d).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (production) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function securityHeaders(production: boolean) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(production) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self), interest-cohort=()" },
    // Razorpay Checkout opens a popup for some banks; it must be able to report back.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  ];
}
