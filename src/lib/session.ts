import { auth } from "@/lib/auth/server";
export async function requireUser() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return null;
  return data.user;
}