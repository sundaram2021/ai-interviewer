import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: { '/api/*': ['./.chatgpt-session-key'] },
};

export default nextConfig;
