import { type Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Banner Maker | Morning Startup Perth',
  description: 'Make a speaker banner for a Morning Startup event',
  robots: { index: false, follow: false },
}

export default function BannerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
