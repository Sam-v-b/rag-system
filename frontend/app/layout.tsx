import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RAG System — Document Intelligence",
  description: "Ask questions across your PDFs, URLs, and YouTube videos",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
