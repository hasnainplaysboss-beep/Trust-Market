import {NextResponse} from "next/server";
// Trust Market handles payment confirmation manually. This endpoint deliberately
// does not create orders, confirm payments, issue refunds, or trigger transfers.
export async function POST(){return NextResponse.json({received:true,mode:"manual",message:"Automatic Stripe payment processing is disabled."});}