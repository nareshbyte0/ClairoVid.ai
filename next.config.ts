import type { NextConfig } from "next";
const isDevelopment = process.env.NODE_ENV === "development";
const config: NextConfig = {
  serverExternalPackages: ["mongodb", "@remotion/bundler", "@remotion/renderer"],
  distDir: isDevelopment ? ".next-dev" : ".next-build",
};
export default config;
