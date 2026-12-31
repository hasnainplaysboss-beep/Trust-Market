import Link from "next/link";
import {sql} from "@/lib/db";
export const dynamic="force-dynamic";
type Listing={id:string;title:string;price_pence:number;condition:string;image_url:string|null};
const categories=[["All items",""],["Women","women"],["Men","men"],["Kids","kids"],["Home","home"],["Electronics","electronics"],["Entertainment","books"],["Sports","sports"],["Luxury","designer"]];
export default async function Home(){
 let count=0;let featured:Listing[]=[];
 try{const rows=await sql`select l.id,l.title,l.price_pence,l.condition,l.photo_keys[1] as image_url,count(*) over()::int as total_count from listings l where l.status='active' order by exists(select 1 from promotions p where p.listing_id=l.id and p.status='active' and p.ends_at>now()) desc,l.created_at desc limit 20`;featured=rows as Listing[];count=rows[0]?.total_count??0;}catch{}
 return <div className="vinted-home">
  <nav className="vinted-categories" aria-label="Shop categories"><div className="vinted-categories-inner">{categories.map(([label,term])=><Link key={label} href={term?"/browse?q="+encodeURIComponent(term):"/browse"}>{label}</Link>)}</div></nav>
  <section className="vinted-promo"><div className="vinted-promo-copy"><span>TRUST MARKET COMMUNITY</span><h1>Dress your way.<br/>Pass it on.</h1><p>Discover pre-loved pieces from people like you.</p><Link href="/browse" className="vinted-promo-button">Explore the catalogue</Link></div><div className="vinted-promo-art" aria-hidden="true"><div className="vinted-promo-shape shape-a"/><div className="vinted-promo-shape shape-b"/><div className="vinted-promo-sticker">PRE-LOVED<br/>LOOKS GOOD</div></div></section>
  <section className="vinted-feed"><div className="vinted-feed-heading"><div><h2>Fresh finds for you</h2><p>{count.toLocaleString("en-GB")} items waiting for a new home</p></div><Link href="/browse">See all items <span>→</span></Link></div>
  {featured.length===0?<div className="vinted-empty"><h3>It’s a little quiet here… for now.</h3><p>Be the first to add something special to Trust Market.</p><Link href="/sell">Sell an item</Link></div>:<div className="vinted-product-grid">{featured.map(item=><article className="vinted-product" key={item.id}><Link href={"/listing/"+item.id} className="vinted-product-link"><div className="vinted-product-photo">{item.image_url?<img src={item.image_url} alt={item.title}/>:<span>TM</span>}<button type="button" className="vinted-favourite" aria-label="Save item" onClick={e=>e.preventDefault()}>♡</button></div><div className="vinted-product-info"><strong>£{(item.price_pence/100).toFixed(2)}</strong><span>{item.title}</span><small>{item.condition.replaceAll("_"," ")}</small></div></Link></article>)}</div>}
  <div className="vinted-sell-banner"><div><span>GIVE YOUR ITEMS A SECOND LIFE</span><h2>Ready to clear out<br/>your wardrobe?</h2></div><Link href="/sell">Start selling <span>→</span></Link></div>
  </section>
 </div>;
}
