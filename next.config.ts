import type { NextConfig } from "next";
const config: NextConfig = {
  async rewrites() {
    return [{ source: "/", destination: "/radar/index.html" }];
  },
};
export default config;
