import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'حساب کاربری',
  robots: { index: false, follow: false },
};


export const instant = false;

export default function AccountRootLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}