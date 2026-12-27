import { currentSession } from "@/lib/os/session";
import { osEnabled, store } from "@/lib/os/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const missing = () => new Response(null, { status: 404, headers: { "cache-control": "no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!osEnabled() || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id)) return missing();
  const picture = await store.picture(await currentSession(), id).catch(() => null);
  if (!picture) return missing();
  return new Response(new Uint8Array(picture.contenuto), {
    headers: {
      "content-type": "image/jpeg",
      // Short on purpose: a removed picture must disappear in a few minutes.
      "cache-control": picture.pubblica ? "public, max-age=300, s-maxage=600" : "private, no-store",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
