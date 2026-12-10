import { describe, expect, it } from "vitest";
import { render, screen } from "#src/testing/test-utils.tsx";
import { MediaDetailHero } from "./media-detail-hero";

// TMDB returns voteAverage 0 and voteCount 0 for a title that nobody has
// rated. The old code showed a "0" badge labelled "User rating: 0 out of 10,
// based on 0 votes", which claimed a rating of zero. These tests check the
// guard that MediaPoster also has: the badge shows when there is at least one
// vote and is dropped otherwise.
describe("MediaDetailHero rating badge", () => {
  it("does not render the rating badge when the title has no votes yet", () => {
    render(
      <MediaDetailHero
        title="Obscure Unrated Film"
        backdropPath={null}
        voteAverage={0}
        voteCount={0}
        meta="2024 • 95 min"
        description="A film nobody has rated yet."
        locale="en"
        trailer={null}
      />,
    );

    // The heading still renders — we're only dropping the rating widget.
    expect(
      screen.getByRole("heading", { name: "Obscure Unrated Film", level: 1 }),
    ).toBeInTheDocument();

    // No role="img" and, crucially, no "0 out of 10" claim anywhere —
    // neither in the visible DOM nor in any accessible name.
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByLabelText(/out of 10/)).toBeNull();
  });
});
