import { describe, expect, it } from "vitest";
import { placeCategory } from "./place-category.ts";

describe("placeCategory", () => {
  it("takes the main type when it names a category", () => {
    expect(
      placeCategory("buddhist_temple", [
        "buddhist_temple",
        "tourist_attraction",
        "place_of_worship",
      ]),
    ).toBe("temple");
    expect(placeCategory("sushi_restaurant", ["restaurant", "food"])).toBe(
      "food",
    );
  });

  it("takes the most telling type when the main type names none", () => {
    expect(placeCategory(null, ["tourist_attraction", "art_gallery"])).toBe(
      "museum",
    );
    expect(placeCategory(null, ["route"])).toBe("other");
  });

  it("tells a mosque or church behind a main type of place of worship", () => {
    expect(
      placeCategory("place_of_worship", ["place_of_worship", "mosque"]),
    ).toBe("mosque");
    expect(placeCategory(null, ["church", "tourist_attraction"])).toBe(
      "church",
    );
  });

  it("does not show a place that is a hotel as the trip's bed", () => {
    expect(placeCategory("hotel", ["hotel", "lodging", "restaurant"])).toBe(
      "other",
    );
  });
});
