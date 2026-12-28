import type { Metadata } from 'next';
import '@fontsource-variable/geist';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Voice Interviewer',
  description:
    'Practice a technical interview out loud with ChatGPT. Get questions based on your target role and public GitHub projects.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
