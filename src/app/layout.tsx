import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "معهد الذهب الأسود العالي للتدريب | بوابة رفع الشهادات والهوية",
  description:
    "نموذج رفع الهوية الوطنية وشهادات منصة منار لمتدربي ساينبوك - معهد الذهب الأسود العالي للتدريب (BGTI)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className={cairo.className}>{children}</body>
    </html>
  );
}
