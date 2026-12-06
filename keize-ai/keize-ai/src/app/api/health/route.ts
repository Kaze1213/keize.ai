import { NextResponse } from "next/server";
import { getEnvStatus } from "@/lib/env";

export async function GET() {
  const status = getEnvStatus();
  return NextResponse.json({
    ok: status.missingRequired.length === 0,
    supabaseConfigured: status.supabaseConfigured,
    providers: status.providers,
    redisConfigured: status.redisConfigured,
    razorpayConfigured: status.razorpayConfigured,
    missingRequired: status.missingRequired,
  });
}
