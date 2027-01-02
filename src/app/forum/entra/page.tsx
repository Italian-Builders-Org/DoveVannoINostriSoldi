import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requestId, safePlace } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { Access } from "../accesso";
import { SignInForm } from "../moduli";

export const metadata: Metadata = { title: "Entra" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  const { poi, richiesta } = await searchParams;
  const next = safePlace(poi);
  if (viewer) redirect(viewer.stato === "in_attesa" ? "/forum/iscriviti" : next ?? "/forum");
  return <Access><SignInForm next={next} request={requestId(richiesta)} /></Access>;
}
