import type { NextConfig } from "next";
const config: NextConfig = {
  // o motor do servidor lê as contas da extensão (extensao/lib) para dar os mesmos números
  outputFileTracingIncludes: { "/api/**": ["./extensao/lib/**"] },
  async rewrites() {
    return [{ source: "/", destination: "/radar/index.html" }];
  },
};
export default config;
