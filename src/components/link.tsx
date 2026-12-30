import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * The site's link. Next.js fetches every linked page ahead of the click by default, and each of those
 * fetches counts as a paid CDN request on Vercel (39% of all requests in Dec 2026). Here a page is
 * fetched only when its link is opened; pass `prefetch` to opt a single link back in.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
