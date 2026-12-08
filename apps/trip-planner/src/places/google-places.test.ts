import { expect, it } from "vitest";
import { googlePlaces } from "./google-places.ts";

function recording(answer: (url: string) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFrom = (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init: init ?? {} });
    return Promise.resolve(answer(url));
  };
  return { calls, fetchFrom: fetchFrom };
}

const fieldMaskOf = (init: RequestInit) =>
  new Headers(init.headers).get("X-Goog-FieldMask");

it("asks Text Search for the place id alone, which Google does not bill", async () => {
  const { calls, fetchFrom } = recording(() =>
    Response.json({ places: [{ id: "ChIJ-belem" }] }),
  );
  const google = googlePlaces("key", fetchFrom);

  expect(await google.searchId("Belém Tower, Lisbon")).toBe("ChIJ-belem");
  expect(fieldMaskOf(calls[0].init)).toBe("places.id");
});

it("asks Place Details for Essentials fields only, and gives null for an id that Google no longer knows", async () => {
  const { calls, fetchFrom } = recording((url) =>
    url.includes("gone")
      ? Response.json({ error: { status: "NOT_FOUND" } }, { status: 404 })
      : Response.json({
          location: { latitude: 38.69, longitude: -9.21 },
          formattedAddress: "Av. Brasília, Lisboa",
        }),
  );
  const google = googlePlaces("key", fetchFrom);

  expect(
    await google.details("ChIJ-belem", { withAddress: true, language: "en" }),
  ).toEqual({
    lat: 38.69,
    lng: -9.21,
    formattedAddress: "Av. Brasília, Lisboa",
  });
  expect(fieldMaskOf(calls[0].init)).toBe("location,formattedAddress");
  expect(
    await google.details("gone", { withAddress: false, language: "en" }),
  ).toBeNull();
  expect(fieldMaskOf(calls[1].init)).toBe("location");
});

it("throws when Google answers with an error, so that nothing is stored", async () => {
  const { fetchFrom } = recording(() => new Response("quota", { status: 429 }));
  await expect(googlePlaces("key", fetchFrom).searchId("x")).rejects.toThrow();
});
