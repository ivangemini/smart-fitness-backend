import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';
import './admin-operations.css';
import './admin-v3.css';
import './admin-navigation.css';

export const metadata: Metadata = {
  title: 'Peptonio Admin',
  description: 'Private Peptonio operations console',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
