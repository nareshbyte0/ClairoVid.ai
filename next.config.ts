import type { NextConfig } from "next";
const config: NextConfig = { serverExternalPackages: ["mongodb", "@remotion/bundler", "@remotion/renderer"], distDir: ".next-build" };
export default config;
