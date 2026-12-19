/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/api/invoices/*/pdf": ["./public/invoice-assets/**/*"],
    "/api/bookings": ["./public/invoice-assets/**/*"],
    "/protected/leads": ["./public/invoice-assets/**/*"],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
