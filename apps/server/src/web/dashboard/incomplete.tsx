"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { albumCover, apiPaths, type IncompleteAlbum, missingText } from "@murmur/shared/client";
import { api } from "../api";
import { Cover } from "../cover";
import { EmptyState, NestedHead } from "../ui";

/** One album with songs missing: on a phone what's missing takes the artist's line. */
export function IncompleteRow({ item }: { item: IncompleteAlbum }) {
  const { album } = item;
  const missing = missingText(item);
  return (
    <Link href={`/music/album/${album.id}`} className="dash-playing dash-link">
      <Cover src={albumCover(album.id, album.coverHash)} color={album.coverColor} title={album.title} className="dash-cover" />
      <span className="dash-text">
        <span className="dash-title">{album.title}</span>
        <span className="muted small dash-sub dash-wide">{album.artist}</span>
        <span className="muted small dash-sub dash-phone">{missing}</span>
      </span>
      <span className="dash-missing">
        {item.expected !== null ? (
          <span className="dash-num dash-have">
            {item.have} of {item.expected}
          </span>
        ) : null}
        <span className="muted small dash-num dash-wide">{missing}</span>
      </span>
    </Link>
  );
}

/** Admins: every album with songs missing, from the dashboard. */
export function IncompleteAlbumsView() {
  const [albums, setAlbums] = useState<IncompleteAlbum[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api<IncompleteAlbum[]>(apiPaths.incompleteAlbums).then(setAlbums, () => setFailed(true));
  }, []);
  return (
    <div className="dash">
      <NestedHead title="Incomplete albums" fallback="/dashboard" />
      {failed ? <p className="small error">Couldn&apos;t load the albums.</p> : null}
      {albums?.length === 0 ? <EmptyState title="Every album is complete" /> : null}
      {albums?.length ? (
        <div className="dash-rows dash-page">
          {albums.map((a) => (
            <IncompleteRow key={a.album.id} item={a} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
