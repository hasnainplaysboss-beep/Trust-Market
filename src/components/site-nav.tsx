import Link from "next/link";

export function SiteNav(){
  return <header className="topbar">
    <div className="nav-inner wrap">
      <Link href="/" className="brand" aria-label="Trust Market home"><span className="brand-mark">t</span><span className="brand-word">trust<span>market</span></span></Link>
      <Link href="/browse" className="nav-search"><span>Search pre-loved fashion, home and more</span><span className="nav-search-icon" aria-hidden="true">⌕</span></Link>
      <nav className="navlinks" aria-label="Main navigation"><Link href="/browse">Discover</Link><Link href="/sell">Sell</Link><Link href="/inbox">Inbox</Link><Link href="/account">My account</Link><Link href="/auth/sign-in" className="nav-signin">Sign in</Link></nav>
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link href="/"><span aria-hidden="true">⌂</span>Home</Link><Link href="/browse"><span aria-hidden="true">⌕</span>Browse</Link><Link href="/sell"><span aria-hidden="true">＋</span>Sell</Link><Link href="/inbox"><span aria-hidden="true">▤</span>Inbox</Link><Link href="/account"><span aria-hidden="true">◯</span>Account</Link></nav>
  </header>;
}
