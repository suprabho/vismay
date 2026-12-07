import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Playwright pulls in native browser drivers — bundling it for the server
  // build breaks at runtime. Marking it external lets render-share routes
  // require it from node_modules at request time.
  //
  // pdf-parse/pdfjs-dist, @napi-rs/canvas and @llamaindex/liteparse load
  // workers or prebuilt native bindings the bundler can't handle. Admin no
  // longer extracts PDFs, but `@vismay/story-pipeline`'s entry still re-exports
  // its ingest code (canvas generate-section imports it), so they stay external
  // to keep the build from trying to bundle them.
  serverExternalPackages: [
    'playwright',
    'playwright-core',
    'pdf-parse',
    'pdfjs-dist',
    '@napi-rs/canvas',
    '@llamaindex/liteparse',
    'undici',
  ],
  // Workspace packages ship TS source; Next must transpile them so `'use client'`
  // directives, JSX, and TS syntax all work when imported from this app.
  transpilePackages: [
    '@vismay/admin-core',
    '@vismay/content-source',
    '@vismay/curious-pipeline',
    '@vismay/club-marks',
    '@vismay/dc-editions',
    '@vismay/html-stories',
    '@vismay/randomizer',
    '@vismay/story-pipeline',
    '@vismay/viz-engine',
    '@vismay/footshorts-viz',
    '@vismay/f1-viz',
    '@vismay/kidzovo-viz',
    '@vismay/starship-viz',
    '@vismay/verticals',
    '@vismay/ui',
    '@vismay/viz-admin',
    '@footshorts/shared',
  ],
  async headers() {
    return [
      {
        // The MCP sign-in consent page (app/mcp/authorize): never framed, so an
        // Allow click can't be hijacked, and no referrer to other sites, since
        // its URL carries the signed request. Not `no-referrer`: under it the
        // browser sends `Origin: null` with the Allow / Cancel form POST, and
        // /api/mcp/authorize refuses it as cross-origin.
        source: '/mcp/authorize/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ]
  },
}

export default nextConfig
