// Lists that load a page at a time (packages/shared/src/paging.ts): pages must neither repeat nor
// skip an item, even when the list changes between two of them.
import { asPage, mergePages, pageOf } from "@murmur/shared/client";
import { expect, it } from "vitest";

const idOf = (s: string) => s;
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));

function all(items: string[], limit: number): string[] {
  const out: string[] = [];
  let cursor = "";
  for (;;) {
    const page = pageOf(items, idOf, cursor, limit);
    out.push(...page.items);
    if (!page.next) return out;
    cursor = page.next;
  }
}

it("walks a list a page at a time, ending with no cursor", () => {
  const items = letters(7);
  expect(pageOf(items, idOf, "", 3)).toEqual({ items: ["a", "b", "c"], next: "3.c", total: 7 });
  expect(all(items, 3)).toEqual(items);
  // A list that ends exactly on a page has no empty page after it.
  expect(pageOf(letters(6), idOf, "3.c", 3).next).toBeNull();
  expect(pageOf([], idOf, "", 3)).toEqual({ items: [], next: null, total: 0 });
});

it("carries on after the last item sent when items were added or removed ahead of it", () => {
  const first = pageOf(letters(6), idOf, "", 3);
  // Two arrive at the top: the next page still starts after "c", so nothing repeats.
  expect(pageOf(["y", "z", ...letters(6)], idOf, first.next!, 3).items).toEqual(["d", "e", "f"]);
  // One before it goes: nothing is skipped.
  expect(pageOf(["a", "c", "d", "e", "f"], idOf, first.next!, 3).items).toEqual(["d", "e", "f"]);
});

it("carries on from the same place when the last item sent is gone", () => {
  // "c" was the third sent and is gone, so "d" sits where it was.
  expect(pageOf(["a", "b", "d", "e"], idOf, "3.c", 2).items).toEqual(["d", "e"]);
  // A cursor that makes no sense starts over rather than failing.
  expect(pageOf(letters(4), idOf, "nonsense", 2).items).toEqual(["a", "b"]);
});

it("shows an item once when it moved between two loads", () => {
  const pages = [
    { items: ["a", "b"], next: "2.b", total: 4 },
    { items: ["b", "c"], next: null, total: 4 },
  ];
  expect(mergePages(pages, idOf)).toEqual(["a", "b", "c"]);
});

it("takes a whole list from a server that doesn't page as one last page", () => {
  expect(asPage(["a", "b"])).toEqual({ items: ["a", "b"], next: null, total: 2 });
});
