import { apiPaths, bookGroups, bookHome, bookList, emptyLibraryReason, FIRST_CARDS, FIRST_GROUPS, firstTab, MAX_PAGE, pageOf, SHELF_IDS } from "@murmur/shared";
import { redirect } from "next/navigation";
import { listBooks } from "@/server/books";
import { getContext } from "@/server/context";
import { hiddenFor, visibleBooks } from "@/server/hidden";
import { getPrefs } from "@/server/prefs";
import { requirePageUser } from "@/server/session";
import { Library } from "@/web/library/library";

export default async function LibraryPage() {
  const user = await requirePageUser();
  const ctx = await getContext();
  const prefs = getPrefs(ctx, user.id);
  // This is also where the app opens, so with Books hidden it goes to the first tab left.
  const first = firstTab(prefs.tabs);
  if (first !== "books") redirect(`/${first}`);
  const books = visibleBooks(await listBooks(ctx, user.id), hiddenFor(ctx, user.id));
  const emptyReason = emptyLibraryReason(ctx.scanState);
  // en-CA formats as YYYY-MM-DD in the server's time zone (TZ).
  const today = new Date().toLocaleDateString("en-CA");
  // Home's shelves go with the page, and the first screen of each full list, so a tab or a shelf
  // opens on its cards at once; the rest of a list loads a page at a time.
  // Play next is dragged into order, so it comes whole.
  const firstOf = (list: Parameters<typeof bookList>[1]) =>
    [apiPaths.bookList(list), pageOf(bookList(books, list), (b) => b.id, "", list.shelf === "playnext" ? MAX_PAGE : FIRST_CARDS)] as const;
  const firsts = Object.fromEntries([firstOf({ sort: "added" }), firstOf({ finished: true }), ...SHELF_IDS.filter((shelf) => shelf !== "continue").map((shelf) => firstOf({ shelf, day: today }))]);
  const groupFirsts = Object.fromEntries(
    (["author", "series"] as const).map((by) => [apiPaths.bookGroups(by), pageOf(bookGroups(books, by), (g) => g.name, "", FIRST_GROUPS)]),
  );
  return (
    <Library home={bookHome(books, today)} firsts={firsts} groupFirsts={groupFirsts} emptyReason={emptyReason} today={today} sections={prefs.bookSections} />
  );
}
