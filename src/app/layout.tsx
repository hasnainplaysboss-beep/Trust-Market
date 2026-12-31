import type { Metadata } from "next";
import "./globals.css";
import { SiteNav } from "@/components/site-nav";
export const metadata:Metadata={title:"Trust Market | Buy and sell with confidence",description:"A UK community marketplace with clear delivery, buyer protection and trusted reviews."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en-GB"><body><SiteNav/><main>{children}</main><footer className="footer">Trust Market · UK marketplace · GBP · <a href="/privacy">Privacy</a></footer></body></html>}