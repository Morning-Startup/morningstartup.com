import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Script from 'next/script'
import './globals.css'
import Navbar from './components/Navbar'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Morning Startup Perth',
  description: 'Perth\'s largest startup community with over 7k members',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="h-full">
      <body className={`${inter.className} h-full`}>
        <Navbar />
        {children}
        <Script
          src="https://in.readout.au/s.js"
          data-key="ro_pk_0cd3c8e51fca780dba0ef3fa54d7e46f4f81493836822b2f"
          strategy="afterInteractive"
        />
      </body>
    </html>
  )
}