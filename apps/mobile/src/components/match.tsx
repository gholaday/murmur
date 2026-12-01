import { useCallback, useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  ALBUM_PROVIDER_NAME,
  type AlbumMatchField,
  type AlbumMatchPreview,
  type AlbumMatchSearch,
  type AlbumMatchValues,
  apiPaths,
  BOOK_PROVIDER_NAME,
  bookMatchText,
  type ArtistPhotoOption,
  artistImage,
  type ArtistSummary,
  duration,
  errorText,
  type MatchField,
  type MatchPreview,
  type MatchSearchResult,
  matchCanApply,
  matchIsSame,
  type MatchValues,
  plural,
  reviewLabel,
  seriesLabel,
  storageKeys,
} from "@murmur/shared/client";
import { api, uploadImage } from "@/lib/api";
import { selectHaptic } from "@/lib/haptics";
import { queryClient } from "@/lib/query";
import { getJson, setJson } from "@/lib/storage";
import { fonts, useTheme } from "@/theme";
import { Cover } from "./cover";
import { BackIcon, CheckIcon, SearchIcon } from "./icons";
import { PictureEdit, usePicturePick } from "./picture-edit";
import { Sheet } from "./sheet";
import { Bone, Skeleton } from "./skeleton";
import { toast } from "./toast";
import { Button, IconButton, Pills, Text } from "./ui";

// Match for admins, like the web's: search, pick a result, review what it changes field by field,
// and apply. Books and albums work the same way; an artist's photo is picked straight from a list.

const bookField = (field: MatchField, label: string) => ({ field, label, text: (v: MatchValues) => bookMatchText(v, field) });

export const BOOK_FIELDS = [
  bookField("cover", "Cover"),
  bookField("title", "Title"),
  bookField("author", "Author"),
  bookField("narrator", "Narrator"),
  bookField("series", "Series"),
  bookField("year", "Year"),
  bookField("description", "Description"),
  bookField("chapters", "Chapters"),
];

const songsText = (v: AlbumMatchValues) => v.songs.map((s) => `${s.number ?? "–"}  ${s.title.trim()}`).join("\n");

export const ALBUM_FIELDS: { field: AlbumMatchField; label: string; text: (v: AlbumMatchValues) => string | null }[] = [
  { field: "cover", label: "Cover", text: (v) => v.coverUrl },
  { field: "title", label: "Title", text: (v) => v.title },
  { field: "year", label: "Year", text: (v) => v.year },
  { field: "genre", label: "Genre", text: (v) => v.genre },
  { field: "tracks", label: "Songs", text: (v) => (v.songs.length ? songsText(v) : null) },
];

// The fields last applied, ticked again at the next review; the same keys as the web's.
const BOOK_FIELDS_KEY = storageKeys.matchFields;
const ALBUM_FIELDS_KEY = storageKeys.albumMatchFields;

function lastOf<F extends string>(key: string, known: { field: F }[]): F[] | null {
  const raw = getJson<unknown>(key);
  return Array.isArray(raw) ? raw.filter((f): f is F => known.some((x) => x.field === f)) : null;
}
export const lastBookFields = () => lastOf(BOOK_FIELDS_KEY, BOOK_FIELDS);
export const lastAlbumFields = () => lastOf(ALBUM_FIELDS_KEY, ALBUM_FIELDS);

// Only stray spaces at the ends are ignored: a change of case or spelling is worth applying.
const norm = (s: string | null) => (s ?? "").trim();

/** Already the result's value. Covers and chapter lists can't be told apart from here, so they never are. */
function sameAs<F extends string, V>(fields: { field: F; text: (v: V) => string | null }[], current: V, proposed: V, field: F) {
  if (field === "cover" || field === "chapters") return false;
  const text = fields.find((f) => f.field === field)!.text;
  return !!text(proposed) && norm(text(current)) === norm(text(proposed));
}

type ResultRef = { provider: string; providerId: string };
const keyOf = (c: ResultRef) => `${c.provider}:${c.providerId}`;

/** Keeps a sheet's subject while it slides away, and counts each opening so its state starts afresh. */
function useOpening<T>(value: T | null) {
  const open = value !== null;
  const [state, setState] = useState({ open, shown: value, round: 0 });
  if (open !== state.open || (open && value !== state.shown)) {
    setState({ open, shown: open ? value : state.shown, round: open && !state.open ? state.round + 1 : state.round });
  }
  return { open, shown: state.shown, round: state.round };
}

/**
 * The picked result's preview, loaded as soon as it's picked so Review can say how many changes it
 * makes. A failed load leaves the count off; Review asks again and says what went wrong.
 */
function usePreviewAhead<P>(picked: ResultRef | null, load: (c: ResultRef) => Promise<P>): P | null {
  const [ahead, setAhead] = useState<{ picked: ResultRef; preview: P } | null>(null);
  useEffect(() => {
    if (!picked) return;
    let live = true;
    load(picked).then(
      (preview) => live && setAhead({ picked, preview }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [picked, load]);
  return ahead && ahead.picked === picked ? ahead.preview : null;
}

// ---------- Books ----------

/**
 * Match for one book, the Match tab of its Edit: what to show in the sheet and its foot. It
 * starts searching for the book's title and author the first time the tab is shown.
 */
export function useBookMatch(bookId: string, shown: boolean, onApplied: () => void) {
  // Once shown, it stays started, so switching tabs doesn't drop a search on its way.
  const [started, setStarted] = useState(shown);
  if (shown && !started) setStarted(true);
  const [result, setResult] = useState<MatchSearchResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<MatchPreview | null>(null);
  const [chosen, setChosen] = useState<Set<MatchField>>(new Set());
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);

  const show = useCallback((r: MatchSearchResult, custom: boolean) => {
    setResult(r);
    setSelected(r.suggested);
    for (const e of r.errors) toast.error(e);
    if (!custom) {
      setTitle(r.query.title);
      setAuthor(r.query.author ?? "");
    }
  }, []);
  const failed = useCallback((err: unknown) => {
    toast.error(errorText(err));
    setResult((r) => r ?? { query: { title: "", author: null, asin: null }, candidates: [], suggested: null, errors: [] });
  }, []);
  // The first search is for what the book has; later ones are for what's typed.
  useEffect(() => {
    if (!started) return;
    let live = true;
    api<MatchSearchResult>(apiPaths.bookMatch(bookId)).then(
      (r) => live && show(r, false),
      (err: unknown) => live && failed(err),
    );
    return () => {
      live = false;
    };
  }, [started, bookId, show, failed]);
  const search = async (custom: { title: string; author: string }) => {
    setBusy(true);
    try {
      show(await api<MatchSearchResult>(apiPaths.bookMatch(bookId, custom)), true);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const picked = result?.candidates.find((x) => keyOf(x) === selected) ?? null;
  const loadPreview = useCallback((c: ResultRef) => api<MatchPreview>(apiPaths.bookMatchPreview(bookId, c)), [bookId]);
  const ahead = usePreviewAhead(picked, loadPreview);

  const review = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const p = ahead ?? (await loadPreview(picked));
      setPreview(p);
      setChosen(new Set(lastBookFields() ?? p.recommended));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  // The fields Review would let you apply, which is what its button counts.
  const changes = ahead ? BOOK_FIELDS.filter((x) => matchCanApply(ahead, x.field)).length : null;
  // A remembered field this result has no value for stays unticked and isn't sent.
  const fields = preview ? [...chosen].filter((f) => matchCanApply(preview, f)) : [];

  const apply = async () => {
    if (!preview || fields.length === 0) return;
    setBusy(true);
    try {
      await api(apiPaths.bookMatch(bookId), { method: "POST", body: { provider: preview.provider, providerId: preview.providerId, fields } });
      setJson(BOOK_FIELDS_KEY, [...chosen]);
      toast.show("Match applied");
      void queryClient.invalidateQueries();
      setPreview(null);
      onApplied();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const candidates = result?.candidates ?? [];
  const foot = preview ? (
    <ApplyButton count={fields.length} busy={busy} onPress={() => void apply()} />
  ) : picked ? (
    <ReviewButton changes={changes} busy={busy} onPress={() => void review()} />
  ) : null;
  const body = (
    <>
      {preview ? (
        <>
          <View style={{ paddingHorizontal: 12 }}>
            <ReviewHead from={BOOK_PROVIDER_NAME[preview.provider]} onBack={() => setPreview(null)} />
          </View>
          <ReviewList
          fields={BOOK_FIELDS}
          current={preview.current}
          proposed={preview.proposed}
          chosen={chosen}
          setChosen={setChosen}
          can={(f) => matchCanApply(preview, f)}
          same={(f) => matchIsSame(preview, f)}
          note={(f) => (f === "chapters" ? preview.chaptersNote : null)}
          />
        </>
      ) : (
        <View style={{ paddingHorizontal: 12, gap: 10, paddingBottom: 8 }}>
          <SearchInput value={title} onChange={setTitle} placeholder="Title" label="Search title" icon onSubmit={() => title.trim() && void search({ title, author })} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <SearchInput value={author} onChange={setAuthor} placeholder="Author" label="Search author" onSubmit={() => title.trim() && void search({ title, author })} />
            <SearchButton disabled={busy || !title.trim()} onPress={() => void search({ title, author })} />
          </View>
          {result === null ? (
            <ResultBones />
          ) : candidates.length === 0 ? (
            <NoResults />
          ) : (
            candidates.map((c) => {
              const k = keyOf(c);
              const on = selected === k;
              return (
                <ResultCard
                  key={k}
                  selected={on}
                  onPress={() => setSelected(on ? null : k)}
                  art={c.coverUrl}
                  title={c.subtitle ? `${c.title}: ${c.subtitle}` : c.title}
                  sub={[c.author, c.narrator ? `read by ${c.narrator}` : null].filter(Boolean).join(", ")}
                  tags={[seriesLabel(c.series, c.seriesPosition), c.durationSec ? duration(c.durationSec) : null, c.year, BOOK_PROVIDER_NAME[c.provider]]}
                  reasons={on ? c.reasons : undefined}
                  score={c.score}
                />
              );
            })
          )}
        </View>
      )}
    </>
  );
  return { body, foot };
}

// ---------- Albums ----------

type AlbumRef = { id: string; title: string; artist: string; trackCount: number };

/** Match metadata for one album: its cover, title, year, genre and songs' titles. */
export function AlbumMatchSheet({ album, onClose }: { album: AlbumRef | null; onClose: () => void }) {
  const { open, shown, round } = useOpening(album);
  return shown ? <AlbumMatch key={round} album={shown} open={open} onClose={onClose} /> : null;
}

function AlbumMatch({ album, open, onClose }: { album: AlbumRef; open: boolean; onClose: () => void }) {
  const [result, setResult] = useState<AlbumMatchSearch | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<AlbumMatchPreview | null>(null);
  const [chosen, setChosen] = useState<Set<AlbumMatchField>>(new Set());
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [busy, setBusy] = useState(false);

  const show = useCallback((r: AlbumMatchSearch, custom: boolean) => {
    setResult(r);
    setSelected(r.suggested);
    for (const e of r.errors) toast.error(e);
    if (!custom) {
      setTitle(r.query.title);
      setArtist(r.query.artist);
    }
  }, []);
  const failed = useCallback((err: unknown) => {
    toast.error(errorText(err));
    setResult((r) => r ?? { query: { title: "", artist: "" }, candidates: [], suggested: null, errors: [] });
  }, []);
  // The first search is for what the album has; later ones are for what's typed.
  useEffect(() => {
    let live = true;
    api<AlbumMatchSearch>(apiPaths.albumMatch(album.id)).then(
      (r) => live && show(r, false),
      (err: unknown) => live && failed(err),
    );
    return () => {
      live = false;
    };
  }, [album.id, show, failed]);
  const search = async (custom: { title: string; artist: string }) => {
    setBusy(true);
    try {
      show(await api<AlbumMatchSearch>(apiPaths.albumMatch(album.id, custom)), true);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const picked = result?.candidates.find((x) => keyOf(x) === selected) ?? null;
  const loadPreview = useCallback((c: ResultRef) => api<AlbumMatchPreview>(apiPaths.albumMatchPreview(album.id, c)), [album.id]);
  const ahead = usePreviewAhead(picked, loadPreview);

  const review = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const p = ahead ?? (await loadPreview(picked));
      setPreview(p);
      setChosen(new Set(lastAlbumFields() ?? p.recommended));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const blocked = (p: AlbumMatchPreview, f: AlbumMatchField) => (f === "tracks" ? p.songsNote : null);
  const same = (p: AlbumMatchPreview, f: AlbumMatchField) =>
    f === "tracks" ? p.proposed.songs.length > 0 && songsText(p.current) === songsText(p.proposed) : sameAs(ALBUM_FIELDS, p.current, p.proposed, f);
  const can = (p: AlbumMatchPreview, f: AlbumMatchField) => !!ALBUM_FIELDS.find((x) => x.field === f)?.text(p.proposed) && !blocked(p, f) && !same(p, f);
  const fields = preview ? [...chosen].filter((f) => can(preview, f)) : [];
  const changes = ahead ? ALBUM_FIELDS.filter((x) => can(ahead, x.field)).length : null;

  const apply = async () => {
    if (!preview || fields.length === 0) return;
    setBusy(true);
    try {
      await api(apiPaths.albumMatch(album.id), { method: "POST", body: { provider: preview.provider, providerId: preview.providerId, fields } });
      setJson(ALBUM_FIELDS_KEY, [...chosen]);
      toast.show("Match applied");
      void queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const candidates = result?.candidates ?? [];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      head={
        preview ? (
          <ReviewHead from={ALBUM_PROVIDER_NAME[preview.provider]} onBack={() => setPreview(null)} />
        ) : (
          <SheetHead title="Match album" sub={`${album.title}, ${album.artist}`} sub2={`Your files: ${plural(album.trackCount, "song")}`} />
        )
      }
      foot={
        preview ? (
          <ApplyButton count={fields.length} busy={busy} onPress={() => void apply()} />
        ) : picked ? (
          <ReviewButton changes={changes} busy={busy} onPress={() => void review()} />
        ) : null
      }
    >
      {preview ? (
        <ReviewList
          fields={ALBUM_FIELDS}
          current={preview.current}
          proposed={preview.proposed}
          chosen={chosen}
          setChosen={setChosen}
          can={(f) => can(preview, f)}
          same={(f) => same(preview, f)}
          note={(f) => blocked(preview, f)}
        />
      ) : (
        <View style={{ paddingHorizontal: 12, gap: 10, paddingBottom: 8 }}>
          <SearchInput value={title} onChange={setTitle} placeholder="Album" label="Search album" icon onSubmit={() => title.trim() && void search({ title, artist })} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <SearchInput value={artist} onChange={setArtist} placeholder="Artist" label="Search artist" onSubmit={() => title.trim() && void search({ title, artist })} />
            <SearchButton disabled={busy || !title.trim()} onPress={() => void search({ title, artist })} />
          </View>
          {result === null ? (
            <ResultBones />
          ) : candidates.length === 0 ? (
            <NoResults />
          ) : (
            candidates.map((c) => {
              const k = keyOf(c);
              const on = selected === k;
              return (
                <ResultCard
                  key={k}
                  selected={on}
                  onPress={() => setSelected(on ? null : k)}
                  art={c.thumbUrl}
                  title={c.title}
                  sub={c.artist}
                  tags={[c.trackCount ? plural(c.trackCount, "song") : null, c.year, c.genre, ALBUM_PROVIDER_NAME[c.provider]]}
                  reasons={on ? c.reasons : undefined}
                  score={c.score}
                />
              );
            })
          )}
        </View>
      )}
    </Sheet>
  );
}

// ---------- Artists ----------

type ArtistRef = ArtistSummary;

/**
 * An artist's photo, like a book's cover tab: the current one, then upload, Deezer's photos, or a
 * link; with a photo set, a way back to the album cover.
 */
export function ArtistPhotoSheet({ artist, onClose }: { artist: ArtistRef | null; onClose: () => void }) {
  const { open, shown, round } = useOpening(artist);
  return shown ? <ArtistPhoto key={round} artist={shown} open={open} onClose={onClose} /> : null;
}

function ArtistPhoto({ artist, open, onClose }: { artist: ArtistRef; open: boolean; onClose: () => void }) {
  const [options, setOptions] = useState<ArtistPhotoOption[] | null>(null);
  const [query, setQuery] = useState(artist.name);
  const [busy, setBusy] = useState(false);

  const url = apiPaths.artistPhotoOptions(artist.id);
  useEffect(() => {
    let live = true;
    api<ArtistPhotoOption[]>(url).then(
      (o) => live && setOptions(o),
      (err: unknown) => {
        if (!live) return;
        toast.error(errorText(err));
        setOptions([]);
      },
    );
    return () => {
      live = false;
    };
  }, [url]);
  const search = async (q: string) => {
    setBusy(true);
    setOptions(null);
    try {
      setOptions(await api<ArtistPhotoOption[]>(apiPaths.artistPhotoOptions(artist.id, q)));
    } catch (err) {
      toast.error(errorText(err));
      setOptions([]);
    } finally {
      setBusy(false);
    }
  };

  // Every save says so, refreshes the artist everywhere, and closes.
  const act = async (send: () => Promise<unknown>, done = "Photo changed") => {
    setBusy(true);
    try {
      await send();
      toast.show(done);
      void queryClient.invalidateQueries();
      onClose();
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const upload = (file: ImagePicker.ImagePickerAsset) => void act(() => uploadImage(apiPaths.artistPhoto(artist.id), file.uri));
  const fromUrl = (u: string) => act(() => api(apiPaths.artistPhoto(artist.id), { method: "POST", body: { url: u } }));
  const picture = usePicturePick();
  const submit = () => {
    const q = query.trim();
    if (!q) return;
    picture.setPicked(null);
    void search(q);
  };

  return (
    <Sheet open={open} onClose={onClose} head={<SheetHead title="Change photo" sub={artist.name} />} foot={picture.foot} tall>
      <View style={{ paddingHorizontal: 12, gap: 14, paddingBottom: 8 }}>
        <PictureEdit
          path={artistImage(artist, 600)}
          title={artist.name}
          round
          source={artist.photoHash ? "Artist photo" : "Album cover"}
          reset={
            artist.photoHash
              ? { label: "Use the album cover", onPress: () => void act(() => api(apiPaths.artistPhoto(artist.id), { method: "PUT", body: { providerId: null } }), "Using the album cover") }
              : undefined
          }
          search={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <SearchInput value={query} onChange={setQuery} placeholder="Artist" label="Search artist" icon onSubmit={submit} />
              <SearchButton disabled={busy || !query.trim()} onPress={submit} />
            </View>
          }
          busy={busy}
          onUpload={upload}
          onLink={fromUrl}
          options={
            options?.map((o) => ({
              key: o.providerId,
              thumb: o.thumbUrl,
              label: `Pick this photo of ${o.name}`,
              caption: o.name,
              // The image goes along, so the server saves the very picture shown.
              apply: () => act(() => api(apiPaths.artistPhoto(artist.id), { method: "PUT", body: { providerId: o.providerId, imageUrl: o.imageUrl } })),
            })) ?? null
          }
          emptyText="No photos found on Deezer."
          picked={picture.picked}
          onPick={picture.setPicked}
        />
      </View>
    </Sheet>
  );
}

// ---------- Pieces ----------

export function SheetHead({ title, sub, sub2 }: { title: string; sub?: string; sub2?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="heading" numberOfLines={1}>
        {title}
      </Text>
      {sub ? (
        <Text variant="small" numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
      {sub2 ? <Text variant="small">{sub2}</Text> : null}
    </View>
  );
}

function ReviewHead({ from, onBack }: { from: string; onBack: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginLeft: -12 }}>
      <IconButton label="Back to the results" onPress={onBack}>
        <BackIcon size={22} color={t.text} />
      </IconButton>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading">Review changes</Text>
        <Text variant="small">From {from}</Text>
      </View>
    </View>
  );
}

/** Review for the picked result, counting its changes once its preview is in. */
function ReviewButton({ changes, busy, onPress }: { changes: number | null; busy: boolean; onPress: () => void }) {
  return <Button label={reviewLabel(changes)} busy={busy} disabled={changes === 0} onPress={onPress} />;
}

function ApplyButton({ count, busy, onPress }: { count: number; busy: boolean; onPress: () => void }) {
  return <Button label={count ? `Apply ${plural(count, "field")}` : "Pick a field"} busy={busy} disabled={count === 0} onPress={onPress} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  icon,
  onSubmit,
  year,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  label: string;
  icon?: boolean;
  onSubmit: () => void;
  /** A four-digit year: number keys only. */
  year?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: t.surface2 }}>
      {icon ? <SearchIcon size={20} color={t.muted} /> : null}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={label}
        placeholderTextColor={t.faint}
        selectionColor={t.accent}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        keyboardType={year ? "number-pad" : undefined}
        maxLength={year ? 4 : undefined}
        style={{ flex: 1, color: t.text, fontFamily: fonts.medium, fontSize: 15 }}
      />
    </View>
  );
}

export function SearchButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  return <Button label="Search" kind="secondary" disabled={disabled} onPress={onPress} style={{ height: 48, paddingHorizontal: 18 }} />;
}

/** A result's score out of 100: green when it's surely the one, amber when it may be. */
export function ScorePill({ score }: { score: number }) {
  const t = useTheme();
  const color = score >= 90 ? "#5ccf8a" : score >= 70 ? "#f0b45a" : null;
  return (
    <View style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: color ? `${color}40` : t.surface2 }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, color: color ?? t.muted }}>{score}</Text>
    </View>
  );
}

function ResultCard({
  selected,
  disabled,
  onPress,
  art,
  title,
  sub,
  tags,
  reasons,
  score,
}: {
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  art: string | null;
  title: string;
  sub?: string;
  tags: (string | null)[];
  reasons?: string[];
  score?: number;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={() => {
        selectHaptic();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 12,
        padding: 10,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: selected ? t.accent : t.line,
        backgroundColor: pressed ? t.surface2 : "transparent",
      })}
    >
      <Cover path={art} title={title} size={56} radius={6} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        {sub ? (
          <Text variant="small" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
        <Pills labels={tags.filter((x): x is string => !!x)} />
        {reasons?.map((r) => (
          <Text key={r} variant="small" style={{ fontSize: 12 }}>
            {r}
          </Text>
        ))}
      </View>
      {score !== undefined ? <ScorePill score={score} /> : null}
    </Pressable>
  );
}

/** Each field a result has: tick it to take it, the old value struck through above the new one. */
function ReviewList<F extends string, V extends { coverWidth: number | null }>({
  fields,
  current,
  proposed,
  chosen,
  setChosen,
  can,
  same,
  note,
}: {
  fields: { field: F; label: string; text: (v: V) => string | null }[];
  current: V;
  proposed: V;
  chosen: Set<F>;
  setChosen: (next: Set<F>) => void;
  can: (f: F) => boolean;
  same: (f: F) => boolean;
  note: (f: F) => string | null;
}) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
      {fields.map(({ field, label, text }) => {
        const ok = can(field);
        const on = ok && chosen.has(field);
        const now = text(current);
        const next = text(proposed);
        const why = note(field);
        return (
          <Pressable
            key={field}
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked: on, disabled: !ok }}
            disabled={!ok}
            onPress={() => {
              selectHaptic();
              const out = new Set(chosen);
              if (on) out.delete(field);
              else out.add(field);
              setChosen(out);
            }}
            style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.line }}
          >
            <View
              style={{
                width: 20,
                height: 20,
                marginTop: 1,
                borderRadius: 6,
                borderWidth: on ? 0 : 1.5,
                borderColor: t.muted,
                backgroundColor: on ? t.accent : "transparent",
                alignItems: "center",
                justifyContent: "center",
                opacity: ok ? 1 : 0.4,
              }}
            >
              {on ? <CheckIcon size={14} color={t.onAccent} /> : null}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="bodyStrong" style={{ fontSize: 14, color: ok ? t.text : t.muted }}>
                {label}
              </Text>
              {field === "cover" ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <CoverWithSize uri={now} width={current.coverWidth} />
                  <Text variant="small">→</Text>
                  <CoverWithSize uri={next} width={proposed.coverWidth} />
                </View>
              ) : same(field) ? (
                <Text variant="small" numberOfLines={2}>
                  {now} <Text variant="small" style={{ color: t.faint }}>Same</Text>
                </Text>
              ) : (
                <>
                  {now ? (
                    <Text variant="small" numberOfLines={field === "tracks" ? 3 : 2} style={{ textDecorationLine: "line-through", color: t.faint }}>
                      {now}
                    </Text>
                  ) : null}
                  <Text numberOfLines={field === "description" ? 4 : undefined} style={{ fontFamily: fonts.medium, fontSize: 14, color: next ? t.text : t.faint }}>
                    {next ?? "None"}
                  </Text>
                </>
              )}
              {why ? (
                <Text variant="small" style={{ color: t.danger }}>
                  {why}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function CoverWithSize({ uri, width }: { uri: string | null; width: number | null }) {
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      <Cover path={uri} title="" size={56} radius={6} />
      <Text variant="small" style={{ fontSize: 11 }}>
        {uri ? (width ? `${width}px` : " ") : "None"}
      </Text>
    </View>
  );
}

function ResultBones() {
  return (
    <Skeleton style={{ gap: 8 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12, padding: 10 }}>
          <Bone width={56} height={56} radius={6} />
          <View style={{ flex: 1, gap: 8, paddingTop: 2 }}>
            <Bone width="70%" height={15} />
            <Bone width="45%" height={11} />
            <Bone width="60%" height={18} radius={9} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

function NoResults({ text = "No results." }: { text?: string }) {
  return (
    <Text variant="small" style={{ textAlign: "center", paddingVertical: 16 }}>
      {text}
    </Text>
  );
}
