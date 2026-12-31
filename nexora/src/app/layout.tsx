import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'NEXORA | ذكاء يحمي إعلاناتك', description: 'منصة ذكاء وتحليل وحماية الحملات الإعلانية' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ar" dir="rtl"><body>{children}</body></html>; }
