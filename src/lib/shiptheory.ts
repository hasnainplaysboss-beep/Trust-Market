type ShiptheoryEnvelope<T> = {success?:boolean; data?:T; error?:unknown; message?:string};
let cachedToken = "";
let tokenExpiresAt = 0;

async function getToken() {
  const email = process.env.SHIPTHEORY_EMAIL;
  const password = process.env.SHIPTHEORY_PASSWORD;
  const partnerTag = process.env.SHIPTHEORY_PARTNER_TAG;
  if (!email || !password || !partnerTag) {
    throw new Error("Shiptheory is not configured. Add the account email, password and marketplace partner tag.");
  }
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;

  const response = await fetch("https://api.shiptheory.com/v1/token", {
    method: "POST",
    headers: {"Accept":"application/json","Content-Type":"application/json","Shiptheory-Partner-Tag":partnerTag},
    body: JSON.stringify({email,password}),
    cache: "no-store"
  });
  const result = await response.json() as ShiptheoryEnvelope<{token?:string}>;
  if (!response.ok || !result.success || !result.data?.token) {
    throw new Error("Shiptheory authentication failed. Check the account credentials and partner tag.");
  }
  cachedToken = result.data.token;
  tokenExpiresAt = Date.now() + 55 * 60_000;
  return cachedToken;
}

export async function shiptheoryRequest<T>(path:string, init:RequestInit = {}):Promise<T> {
  const partnerTag = process.env.SHIPTHEORY_PARTNER_TAG;
  if (!partnerTag) throw new Error("Shiptheory marketplace partner tag is not configured.");
  const token = await getToken();
  const response = await fetch("https://api.shiptheory.com/v1"+path, {
    ...init,
    headers: {
      "Accept":"application/json",
      "Content-Type":"application/json",
      "Authorization":"Bearer "+token,
      "Shiptheory-Partner-Tag":partnerTag,
      ...(init.headers || {})
    },
    cache: "no-store"
  });
  const body = await response.json() as T & {error?:unknown;message?:string};
  if (!response.ok) {
    const detail = typeof body.message === "string" ? body.message : "The shipping provider rejected the request.";
    throw new Error(detail);
  }
  return body;
}

export type ShiptheoryRate = {
  name:string;
  cost:number;
  currency:string;
  service_id:number;
};
export type ShiptheoryCourierRates = {
  alias:string;
  increment:number;
  display_name:string;
  error?:boolean;
  error_message?:string;
  rates:ShiptheoryRate[];
};
export type ShiptheoryRatesResponse = {live_rates:ShiptheoryCourierRates[]};

export function carrierDisplayName(carrier:string) {
  return carrier === "royal_mail" ? "Royal Mail" : carrier === "inpost" ? "InPost" : carrier === "evri" ? "Evri" : "DPD";
}
