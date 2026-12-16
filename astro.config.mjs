import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.patriziaservadio.it',
  trailingSlash: 'ignore',
  integrations: [sitemap()],
  // Redirect dai vecchi URL di WordPress
  redirects: {
    '/20-2': '/eventi',
  },
});
