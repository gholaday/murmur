// A long list's reorder is sent as one move (packages/shared/src/paging.ts): which row moved has
// to be read right from the order before and after a drag.
import { movedKey } from "@murmur/shared/client";
import { expect, it } from "vitest";

const order = (s: string) => s.split("");

it("finds the one row a drag moved", () => {
  expect(movedKey(order("abcd"), order("abcd"))).toBeNull();
  // Down the list, up the list, to the top and to the end.
  expect(movedKey(order("abcd"), order("bcad"))).toBe("a");
  expect(movedKey(order("abcd"), order("adbc"))).toBe("d");
  expect(movedKey(order("abcd"), order("dabc"))).toBe("d");
  expect(movedKey(order("abcd"), order("bcda"))).toBe("a");
});

it("names either row when two neighbours swap, since moving one is the same as moving the other", () => {
  const moved = movedKey(order("abcd"), order("acbd"));
  expect(["b", "c"]).toContain(moved);
});
