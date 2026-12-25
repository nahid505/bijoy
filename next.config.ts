import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];
// Content-Security-Policy (per-request nonce) and HSTS (HTTPS deployments) are set in src/middleware.ts.

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  // `npm run dev` opened from other computers on the local network (private address ranges only)
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  // business backup restore uploads files up to 50 MB through a server action (default limit: 1 MB)
  experimental: { serverActions: { bodySizeLimit: "55mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      { source: "/auto-rice-mill/paddy-purchase", destination: "/purchases/paddy/new", permanent: false },
      { source: "/purchases/new", destination: "/vouchers/purchase/new", permanent: false },
      { source: "/sales/new", destination: "/vouchers/sales/new", permanent: false },
      { source: "/auto-rice-mill/milling", destination: "/production/new", permanent: false },
      { source: "/vouchers/v/new", destination: "/depot/deliveries/new", permanent: false },
      { source: "/vouchers/view/:id", destination: "/vouchers/v/:id", permanent: false },
      { source: "/vouchers/edit/:id", destination: "/vouchers/v/:id/edit", permanent: false },
    ];
  },
};

export default nextConfig;
