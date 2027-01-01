import {NextRequest, NextResponse} from 'next/server';
import {z} from 'zod';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';

const schema = z.object({
  status: z.enum(['under_review', 'resolved_buyer', 'resolved_seller', 'refunded']),
  note: z.string().min(5).max(2000),
});

export async function PATCH(req: NextRequest, {params}: {params: Promise<{id: string}>}) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  if (user.role !== 'admin') return NextResponse.json({error: 'Admin access required'}, {status: 403});
  const {id} = await params;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({error: parsed.error.flatten()}, {status: 400});

  if (parsed.data.status === 'refunded') {
    const check = await sql`
      select o.id, o.item_price_pence + o.shipping_pence + o.protection_pence as total_pence,
        o.stripe_refunded_amount_pence
      from disputes d join orders o on o.id = d.order_id
      where d.id = ${id} and d.status in('open', 'under_review', 'resolved_buyer')
      limit 1
    `;
    if (!check.length || Number(check[0].stripe_refunded_amount_pence || 0) < Number(check[0].total_pence)) {
      return NextResponse.json({error: 'Stripe has not confirmed a full refund for this order. Issue the refund from the Stripe refund queue first.'}, {status: 409});
    }
  }

  const rows = await sql`
    update disputes set status = ${parsed.data.status}, reviewed_by = ${user.id},
      resolution_note = ${parsed.data.note},
      resolved_at = case when ${parsed.data.status} = 'under_review' then null else now() end
    where id = ${id} and status in('open', 'under_review', 'resolved_buyer')
    returning order_id, status
  `;
  if (!rows.length) return NextResponse.json({error: 'Dispute not found or already resolved'}, {status: 404});
  if (parsed.data.status === 'under_review' || parsed.data.status === 'resolved_buyer') {
    await sql`
      update orders set status = 'disputed', seller_funds_status = 'paused',
        shipping_funds_status = case when shipping_pence > 0 then 'paused' else shipping_funds_status end
      where id = ${rows[0].order_id}
    `;
  }
  if (parsed.data.status === 'refunded') {
    await sql`
      update orders set status = 'refunded', seller_funds_status = 'refunded',
        shipping_funds_status = 'refunded'
      where id = ${rows[0].order_id}
    `;
  }
  if (parsed.data.status === 'resolved_seller') {
    await sql`
      update orders set status = 'completed'
      where id = ${rows[0].order_id} and status = 'disputed'
    `;
  }
  return NextResponse.json({updated: true, status: parsed.data.status, stripeRefundRequired: parsed.data.status === 'resolved_buyer'});
}