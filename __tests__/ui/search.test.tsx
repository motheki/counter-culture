import { stubGlobal } from "./stub-global";
import "./mocks/navigation";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { SearchPalette } from "../../src/components/search/search-palette";
import { SectionBar } from "../../src/components/layout/section-bar";

const brady = {
  league: "nfl",
  kind: "player",
  id: "00-0019596",
  name: "Tom Brady",
  detail: "QB · 2000–2022",
  image: null,
  href: "/nfl/players/00-0019596",
};
const alabama = {
  league: "college",
  kind: "team",
  id: "333",
  name: "Alabama",
  detail: "SEC · FBS",
  image: null,
  href: "/college/teams/333",
};
function stubSuggest(status = 200) {
  const fetcher = vi.fn(async (input: string) => {
    const q = new URL(input, "https://x.test").searchParams.get("q") ?? "";
    const matches = [brady, alabama].filter((s) =>
      s.name.toLowerCase().startsWith(q.toLowerCase()),
    );
    return status === 200
      ? new Response(JSON.stringify({ query: q, suggestions: matches }), {
          status,
        })
      : new Response("Not found", { status });
  });
  stubGlobal("fetch", fetcher);
  return fetcher;
}
afterEach(() => {
  vi.clearAllMocks();
});

async function openPalette() {
  const user = userEvent.setup();
  render(<SearchPalette />);
  await user.keyboard("/");
  const input = await screen.findByRole("combobox", {
    name: "Search players and teams",
  });
  await act(async () => input.focus());
  return { user, input };
}

test("the palette suggests while typing with one debounced request", async () => {
  const fetcher = stubSuggest();
  const { user, input } = await openPalette();
  await user.type(input, "tom");
  const option = await screen.findByRole("option", { name: /Tom Brady/ });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toBe("/api/search/suggest?q=tom&league=all&limit=8");
  expect(option.getAttribute("href")).toBe("/nfl/players/00-0019596");
  expect(option.textContent).toContain("NFL");
});

test("a missing endpoint shows no options and no error", async () => {
  const fetcher = stubSuggest(404);
  const { user, input } = await openPalette();
  await user.type(input, "tom");
  await waitFor(() => expect(fetcher).toHaveBeenCalled());
  expect(screen.queryAllByRole("option")).toHaveLength(0);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the palette opens with / and searches within the chosen league", async () => {
  const fetcher = stubSuggest();
  const user = userEvent.setup();
  render(<SearchPalette />);
  expect(screen.getByRole("button", { name: "Search players and teams" })).toBeTruthy();
  await user.keyboard("/");
  const input = await screen.findByRole("combobox", {
    name: "Search players and teams",
  });
  await act(async () => input.focus());
  await user.type(input, "tom");
  expect(await screen.findByRole("option", { name: /Tom Brady/ })).toBeTruthy();
  await user.click(screen.getByRole("radio", { name: "College" }));
  await waitFor(() =>
    expect(fetcher).toHaveBeenLastCalledWith(
      "/api/search/suggest?q=tom&league=college&limit=8",
      expect.anything(),
    ),
  );
});

test("section jumps replace the URL hash instead of adding history entries", async () => {
  const push = vi.spyOn(history, "pushState");
  const replace = vi.spyOn(history, "replaceState");
  render(
    <>
      <SectionBar sections={[{ id: "career", label: "Career" }]} />
      <section id="career">Career</section>
    </>,
  );
  stubGlobal("matchMedia", () => ({ matches: true }));
  const user = userEvent.setup();
  await user.click(screen.getByRole("link", { name: "Career" }));
  expect(replace).toHaveBeenCalledWith(history.state, "", "#career");
  expect(push).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "Career" }).getAttribute("aria-current")).toBe(
    "location",
  );
});

test("an image that failed still loads when its source changes", async () => {
  const { EntityImage } = await import("../../src/components/data/entity-image");
  const { container, rerender } = render(
    <EntityImage name="A" src="https://a.espncdn.com/i/teamlogos/nfl/500/buf.png" kind="logo" />,
  );
  const first = container.querySelector("img")!;
  act(() => {
    first.dispatchEvent(new Event("error"));
  });
  expect(container.querySelector("img")).toBeNull();
  rerender(
    <EntityImage name="B" src="https://a.espncdn.com/i/teamlogos/nfl/500/mia.png" kind="logo" />,
  );
  expect(container.querySelector("img")).not.toBeNull();
});
