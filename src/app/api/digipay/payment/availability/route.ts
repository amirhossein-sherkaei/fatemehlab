import { NextResponse } from "next/server";
import {
  isDigipayCredentialsConfigured,
  isDigipayPaymentsEnabled,
} from "@/lib/digipay";


export async function GET() {
  const available = isDigipayPaymentsEnabled() && isDigipayCredentialsConfigured();

  return NextResponse.json(
    { success: true, available },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        Pragma: "no-cache",
      },
    },
  );
}