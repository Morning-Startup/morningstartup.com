/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: { serverComponentsExternalPackages: ['@gradio/client'] },
  // Keeps the banner maker and its files out of search results
  headers: async () => [
    {
      source: '/banner/:path*',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
    },
  ],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'secure.meetupstatic.com',
        pathname: '**',
      },
    ],
  },
}

module.exports = nextConfig