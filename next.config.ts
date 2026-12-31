import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The phone used to live at /phone; it is the home page now. Exact match only, so the images
  // under public/phone/ (e.g. /phone/icons/...) are still served.
  async redirects() {
    return [{ source: "/phone", destination: "/", permanent: true }];
  },
};

export default nextConfig;
