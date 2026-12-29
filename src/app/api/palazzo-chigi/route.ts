import { NextRequest, NextResponse } from "next/server.js";

import { contoAnno } from "@/lib/palazzo-chigi";
import { loadPalazzoChigi } from "@/lib/palazzo-chigi-store";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const data = loadPalazzoChigi();
  const rawYear = request.nextUrl.searchParams.get("anno")?.trim();
  const year = rawYear ? (/^\d{4}$/u.test(rawYear) ? Number(rawYear) : NaN) : data.anni.at(-1)!;
  const account = contoAnno(data, year);
  if (!account) {
    return NextResponse.json({ ok: false, error: "Il rendiconto richiesto non è disponibile.", availableYears: data.anni }, { status: 404 });
  }
  return NextResponse.json(
    { ok: true, data: account, provenance: { acquiredAt: data.aggiornato, source: data.fonti.find((f) => f.id === "rendiconto") }, availableYears: data.anni },
    { headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" } },
  );
}
