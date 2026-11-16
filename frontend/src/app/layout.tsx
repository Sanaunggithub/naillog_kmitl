import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nail Log",
  description: "Sign in to manage your hospital's people and records.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
