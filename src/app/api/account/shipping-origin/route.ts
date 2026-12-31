import {NextRequest, NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: "Sign in required"}, {status: 401});
  const rows = await sql`select shipping_address_id from users where id = ${user.id} limit 1`;
  return NextResponse.json({shippingAddressId: rows[0]?.shipping_address_id ?? null});
}

export async function PUT(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: "Sign in required"}, {status: 401});
  const parsed = z.object({addressId: z.string().uuid()}).safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({error: parsed.error.flatten()}, {status: 400});
  const address = await sql`select id from addresses where id = ${parsed.data.addressId} and user_id = ${user.id} limit 1`;
  if (!address.length) return NextResponse.json({error: "Choose an address saved to your own account."}, {status: 400});
  await sql`update users set shipping_address_id = ${parsed.data.addressId} where id = ${user.id}`;
  return NextResponse.json({saved: true});
}
