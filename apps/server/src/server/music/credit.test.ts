import { creditParts } from "@murmur/shared";
import { expect, it } from "vitest";

const midnight = { id: "m", name: "The Midnight" };
const nikki = { id: "n", name: "Nikki Flores" };

it("links each artist's name in the credit", () => {
  expect(creditParts("The Midnight feat. Nikki Flores", [midnight, nikki])).toEqual([
    { text: "The Midnight", artistId: "m" },
    { text: " feat. " },
    { text: "Nikki Flores", artistId: "n" },
  ]);
  expect(creditParts("Song (feat. The Midnight)", [midnight])).toEqual([
    { text: "Song (feat. " },
    { text: "The Midnight", artistId: "m" },
    { text: ")" },
  ]);
});

it("links the whole credit to the first artist when it names none of them", () => {
  expect(creditParts("Midnight", [midnight])).toEqual([{ text: "Midnight", artistId: "m" }]);
});
