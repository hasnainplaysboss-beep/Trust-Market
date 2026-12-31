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
    throw new Error("Shiptheory HTTP "+response.status+": "+detail);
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

export type ShippingAddress = {
  name:string;
  email:string;
  line1:string;
  line2?:string|null;
  city:string;
  postcode:string;
};

export async function getLiveCarrierRates(input:{
  carrier:string;
  reference:string;
  itemTitle:string;
  itemValuePence:number;
  weightGrams:number;
  parcelSize:string;
  lengthCm:number;
  widthCm:number;
  heightCm:number;
  sender:ShippingAddress;
  recipient:ShippingAddress;
}) {
  const couriers=await shiptheoryRequest<ShiptheoryCourierRates[]>("/rating/couriers");
  const target=carrierDisplayName(input.carrier).toLowerCase();
  const available=(Array.isArray(couriers)?couriers:[]).filter(c=>
    c.display_name?.toLowerCase().includes(target) || c.alias?.toLowerCase().includes(target)
  );
  if(!available.length) throw new Error(carrierDisplayName(input.carrier)+" is not connected for live rating on the shipping account.");

  const split=(value:string)=>{
    const parts=value.trim().split(/\s+/).filter(Boolean);
    return {firstname:parts[0]||"Trust",lastname:parts.slice(1).join(" ")||"Market"};
  };
  const senderName=split(input.sender.name);
  const recipientName=split(input.recipient.name);
  const weightKg=Number(input.weightGrams)/1000;
  const packageEnv=process.env["SHIPTHEORY_PACKAGE_"+input.parcelSize.toUpperCase()+"_ID"];
  const packages=packageEnv&&Number.isInteger(Number(packageEnv))?[{id:Number(packageEnv),weight:Math.round(weightKg*100)/100}]:undefined;
  const response=await shiptheoryRequest<ShiptheoryRatesResponse>("/rating",{
    method:"POST",
    body:JSON.stringify({
      reference:"TM"+input.reference.replaceAll("-","").slice(0,20),
      reference2:input.reference,
      rating_couriers:available.map(c=>({alias:c.alias,increment:c.increment})),
      shipment_detail:{weight:weightKg,parcels:1,value:Number(input.itemValuePence)/100,currency_code:"GBP"},
      recipient:{
        firstname:recipientName.firstname,lastname:recipientName.lastname,
        address_line_1:input.recipient.line1,address_line_2:input.recipient.line2||undefined,
        city:input.recipient.city,postcode:input.recipient.postcode,country:"GB",email:input.recipient.email
      },
      sender:{
        firstname:senderName.firstname,lastname:senderName.lastname,
        address_line_1:input.sender.line1,address_line_2:input.sender.line2||undefined,
        city:input.sender.city,postcode:input.sender.postcode,country:"GB",email:input.sender.email
      },
      products:[{name:input.itemTitle,sku:input.reference,qty:1,value:Number(input.itemValuePence)/100,weight:weightKg,length:input.lengthCm,width:input.widthCm,height:input.heightCm}],
      ...(packages?{packages}:{})
    })
  });
  return (response.live_rates||[])
    .filter(rate=>!rate.error && available.some(c=>c.alias===rate.alias))
    .flatMap(rate=>(rate.rates||[]).map(option=>({
      carrier:input.carrier,
      serviceId:option.service_id,
      name:option.name,
      pricePence:Math.round(Number(option.cost)*100),
      currency:option.currency||"GBP"
    })))
    .filter(option=>Number.isInteger(option.serviceId)&&option.pricePence>0);
}
