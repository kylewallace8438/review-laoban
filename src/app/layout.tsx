import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Header } from "@/components/header";
import "./globals.css";

const font = Be_Vietnam_Pro({
  variable: "--font-sans-vn",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: { default: "Review Lão Bản", template: "%s · Review Lão Bản" },
  description: "Review thật về các dịch vụ kéo phó bản Delta Force: giá theo giờ, người kéo, ưu điểm và nhược điểm.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${font.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Header />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-line py-6 text-center text-sm text-muted">
          Review Lão Bản
        </footer>
      </body>
    </html>
  );
}
