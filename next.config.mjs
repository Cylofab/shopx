/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["oracledb"],
  },
  webpack: (config) => {
    config.externals.push("oracledb");
    return config;
  },
};

export default nextConfig;
