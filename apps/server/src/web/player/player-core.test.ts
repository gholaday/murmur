import { expect, it } from "vitest";
import { createPlayerCore, DEFAULT_AD_PREFS, type Playable, type PlayerMedia, type ProgressItem, type SavedPlace, storageKeys, type TrackDto, trackToPlayable } from "@murmur/shared/client";

// The shared player's ordering and timing rules, with fake audio.

const track = (id: string, durationSec = 200): TrackDto => ({
  id,
  title: id,
  albumId: "al",
  album: "Album",
  artistId: "ar",
  artist: "Artist",
  discNo: null,
  trackNo: null,
  durationSec,
  mimeType: "audio/mpeg",
  coverHash: null,
  inMusic: true,
});

function setup() {
  const saved: ProgressItem[] = [];
  const loads: Array<{ id: string; at: number }> = [];
  const fades: number[] = [];
  const json = new Map<string, unknown>();
  let clock = 0;
  const media: PlayerMedia & { preloadedId: string | null; isPlaying: boolean } = {
    preloadedId: null,
    isPlaying: false,
    get playing() {
      return this.isPlaying;
    },
    duration: 0,
    load(it: Playable, _file: number, at: number, autoplay: boolean) {
      queueMicrotask(() => core.loaded(it.durationSec));
      loads.push({ id: it.id, at });
      this.isPlaying = autoplay;
    },
    play() {
      this.isPlaying = true;
    },
    pause() {
      this.isPlaying = false;
    },
    seekTo() {},
    setRate() {},
    setFade(level: number) {
      fades.push(level);
    },
    preload(it: Playable) {
      this.preloadedId = it.id;
      return true;
    },
    swapToPreloaded() {
      loads.push({ id: `${this.preloadedId}(preloaded)`, at: 0 });
      return true;
    },
    dropPreloaded() {
      this.preloadedId = null;
    },
    unload() {},
  };
  const core = createPlayerCore({
    media,
    api: () => Promise.reject(new Error("offline")),
    refused: () => false,
    toast: () => undefined,
    toastError: () => undefined,
    getJson: () => null,
    setJson: (key, value) => void json.set(key, value),
    removeKey: () => undefined,
    saveProgress: (entry) => void saved.push(entry),
    saveListening: () => undefined,
    addListening: () => undefined,
    countPlay: () => undefined,
    loadPlayable: () => Promise.reject(new Error("offline")),
    adPrefs: () => DEFAULT_AD_PREFS,
    now: () => clock,
  });
  /** Plays on for `sec` seconds from `from`, a tick each second. */
  const playOn = (from: number, sec: number) => {
    for (let t = from; t <= from + sec; t++) {
      clock += 1000;
      core.time(t, true);
    }
  };
  return { core, media, loads, saved, json, playOn, fades };
}

const album = { kind: "album" as const, refId: "al", title: "Album", tracks: [track("a"), track("b"), track("c")] };

it("preloads the next song near the end and hands over to it without loading again", () => {
  const { core, media, loads, playOn } = setup();
  core.playMusic(album, 0);
  core.playingChanged(true);
  playOn(185, 6);
  expect(media.preloadedId).toBe("b");
  core.ended();
  expect(core.getState().item?.id).toBe("b");
  expect(loads.map((l) => l.id)).toEqual(["a", "b(preloaded)"]);
});

it("restarts the song on Previous once it's more than 3 seconds in", () => {
  const { core, playOn } = setup();
  core.playMusic(album, 1);
  core.playingChanged(true);
  playOn(0, 5);
  core.trackStep(-1);
  expect(core.getState().item?.id).toBe("b");
  core.trackStep(-1);
  expect(core.getState().item?.id).toBe("a");
});

it("keeps a song's place on the device, not on the server, and puts it back paused there", () => {
  const { core, media, loads, saved, json, playOn } = setup();
  core.playMusic(album, 1);
  core.playingChanged(true);
  playOn(0, 42);
  core.playingChanged(false);
  const place = json.get(storageKeys.nowPlaying) as SavedPlace;
  expect(place).toEqual({ itemType: "track", itemId: "b", at: 42 });
  expect(saved).toEqual([]);

  const next = setup();
  next.core.restore(place, trackToPlayable(track("b")));
  expect(next.loads).toEqual([{ id: "b", at: 42 }]);
  expect(next.media.isPlaying).toBe(false);
  // The next song starts from the top, and is saved without a place.
  core.trackStep(1);
  expect(loads.at(-1)).toEqual({ id: "c", at: 0 });
  expect(json.get(storageKeys.nowPlaying)).toEqual({ itemType: "track", itemId: "c" });
  expect(media.isPlaying).toBe(true);
});

const book: Playable = {
    type: "book",
    id: "bk",
    title: "Book",
    subtitle: null,
    coverPath: null,
    coverPathLarge: null,
    color: null,
    durationSec: 100,
    files: [{ path: "/f", startSec: 0, durationSec: 100 }],
    chapters: [],
    podcastId: null,
    album: null,
    startAt: 0,
    speed: 1,
  };

it("saves a book's place on pause, and a stop at its end as finished, once", () => {
  const { core, saved, playOn } = setup();
  core.play(book);
  core.playingChanged(true);
  playOn(10, 3);
  core.playingChanged(false);
  expect(saved.at(-1)).toMatchObject({ itemId: "bk", positionSec: 13, finished: false });
  core.playingChanged(true);
  playOn(99, 0);
  core.playingChanged(false);
  expect(saved.at(-1)).toMatchObject({ itemId: "bk", positionSec: 100, finished: true });
  // The end event that follows doesn't send it again.
  const before = saved.length;
  core.ended();
  expect(saved.length).toBe(before);
});

it("finishes a book when it plays to the end", () => {
  const { core, saved, playOn } = setup();
  core.play(book);
  core.playingChanged(true);
  playOn(98, 2);
  core.ended();
  expect(saved.at(-1)).toMatchObject({ itemId: "bk", positionSec: 100, finished: true });
});

it("finishes a book when the sleep timer's End of book stops it", () => {
  const { core, media, saved, playOn } = setup();
  core.play(book);
  core.playingChanged(true);
  core.setSleep({ mode: "chapter", endSec: 100 });
  playOn(97, 3);
  expect(media.isPlaying).toBe(false);
  core.playingChanged(false);
  expect(saved.at(-1)).toMatchObject({ itemId: "bk", finished: true });
});

it("fades the sleep timer's last seconds out, and back to full volume once it stops", () => {
  const { core, media, playOn, fades } = setup();
  core.play(book);
  core.playingChanged(true);
  core.setSleep({ mode: "chapter", endSec: 100 });
  playOn(80, 15);
  expect(fades.at(-1)).toBeCloseTo(0.5, 1);
  playOn(96, 4);
  expect(media.isPlaying).toBe(false);
  expect(fades.at(-1)).toBe(1);
});

it("turns the fade back up when the end comes before a tick catches it", () => {
  const { core, playOn, fades } = setup();
  core.play(book);
  core.playingChanged(true);
  core.setSleep({ mode: "chapter", endSec: 100 });
  playOn(80, 15);
  core.ended();
  expect(core.getState().sleep).toEqual({ mode: "off" });
  expect(fades.at(-1)).toBe(1);
});

it("adds five minutes to a running timer, from its end, at full volume", () => {
  const { core } = setup();
  const endsAt = Date.now() + 60_000;
  core.setSleep({ mode: "timer", endsAt });
  core.addSleepMinutes(5);
  expect(core.getState().sleep).toEqual({ mode: "timer", endsAt: endsAt + 300_000 });
  core.setSleep({ mode: "off" });
});
