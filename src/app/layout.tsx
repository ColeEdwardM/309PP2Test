import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SportsDeck",
  description: "Sports discussion platform",
};

//THIS IS A PLACEHOLDER LAYOUT GENERATED WITH CHATGPT, FEEL FREE TO REPLACE BUT MAKE SURE TO 
//KEEP THE NAV BAR (ITS PART OF THE HANDOUT)

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        {/* NAVBAR */}
        <nav className="w-full border-b bg-white shadow-sm">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
            
            {/* Logo / Brand */}
            <Link href="/" className="text-xl font-bold text-gray-800">
              SportsDeck
            </Link>

            {/* Navigation Links */}
            <div className="flex items-center gap-6 text-sm font-medium text-gray-600">
              <Link href="/" className="hover:text-black transition">
                Home
              </Link>
              <Link href="/threads" className="hover:text-black transition">
                Threads
              </Link>
              <Link href="/matches" className="hover:text-black transition">
                Matches
              </Link>
            </div>

            {/* User Section (placeholder for now) */}
            <div className="flex items-center gap-4">
              <Link
                href="/login"
                className="text-sm text-gray-600 hover:text-black transition"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="text-sm bg-black text-white px-3 py-1.5 rounded-md hover:bg-gray-800 transition"
              >
                Sign Up
              </Link>
            </div>
          </div>
        </nav>

        {/* PAGE CONTENT */}
        <main className="max-w-6xl mx-auto px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
