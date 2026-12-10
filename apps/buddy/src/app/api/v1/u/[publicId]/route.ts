import { readPublicPetState } from "#src/server/read-public-pet-state.ts";
import { withLegacyNames } from "#src/server/with-legacy-names.ts";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/v1/u/[publicId]">,
) {
  const { publicId } = await params;
  const state = await readPublicPetState(publicId);
  const headers = { "Access-Control-Allow-Origin": "*" };
  if (!state) {
    return Response.json({ error: "not found" }, { status: 404, headers });
  }
  // No stale-while-revalidate: a page made private must leave the CDN
  // within the 30 s.
  return Response.json(withLegacyNames(state), {
    headers: { ...headers, "Cache-Control": "public, s-maxage=30" },
  });
}
