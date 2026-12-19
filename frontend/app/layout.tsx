import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'Enterprise Platform' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions (e.g. one that adds data-hcalls-extension) write attributes onto
    // <html> before React hydrates. This only ignores attribute mismatches on this one
    // element, so real hydration bugs in the page still surface.
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
