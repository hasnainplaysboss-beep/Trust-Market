import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';

export async function POST(_req: Request, {params}: {params: Promise<{id: string}>}) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  const {id} = await params;
  const rows = await sql`
    update orders
    set status = 'completed', buyer_confirmed_at = now()
    where id = ${id} and buyer_id = ${user.id} and status in('in_transit', 'delivered')
      and not exists(
        select 1 from disputes d where d.order_id = orders.id
          and d.status in('open', 'under_review', 'resolved_buyer', 'refunded')
      )
    returning id
  `;
  if (!rows.length) return NextResponse.json({error: 'Only the buyer can confirm a dispatched order with no active dispute.'}, {status: 409});
  return NextResponse.json({confirmed: true, message: 'Receipt confirmed. This completes the Trust Market order. The seller payment was already made directly to their connected Stripe balance; Stripe controls bank settlement and payouts.'});
}