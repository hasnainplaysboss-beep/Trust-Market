import Link from "next/link";
export function SiteNav(){
 return <header className="topbar vinted-topbar">
  <div className="nav-inner vinted-nav-inner">
   <Link href="/" className="brand vinted-brand" aria-label="Trust Market home"><span className="brand-word">trust<span>market</span></span></Link>
   <Link href="/browse" className="nav-search vinted-search"><span>Search for anything</span><span className="nav-search-icon" aria-hidden="true">⌕</span></Link>
   <nav className="navlinks vinted-navlinks" aria-label="Main navigation"><Link href="/auth/sign-in">Sign in</Link><Link href="/auth/sign-up">Join</Link><Link href="/sell" className="vinted-sell-link">Sell now</Link><Link href="/inbox">Inbox</Link><Link href="/account">Profile</Link></nav>
  </div>
  <nav className="vinted-categories" aria-label="Shop categories"><div className="vinted-categories-inner"><Link href="/browse">All items</Link><Link href="/browse?q=women">Women</Link><Link href="/browse?q=men">Men</Link><Link href="/browse?q=kids">Kids</Link><Link href="/browse?q=home">Home</Link><Link href="/browse?q=electronics">Electronics</Link><Link href="/browse?q=books">Entertainment</Link><Link href="/browse?q=sports">Sports</Link><Link href="/browse?q=designer">Designer</Link></div></nav>
  <nav className="mobile-nav" aria-label="Mobile navigation"><Link href="/"><span aria-hidden="true">⌂</span>Home</Link><Link href="/browse"><span aria-hidden="true">⌕</span>Browse</Link><Link href="/sell"><span aria-hidden="true">＋</span>Sell</Link><Link href="/inbox"><span aria-hidden="true">▤</span>Inbox</Link><Link href="/account"><span aria-hidden="true">◯</span>Profile</Link></nav>
 </header>;
}
