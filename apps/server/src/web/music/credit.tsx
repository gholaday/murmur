"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { creditParts, type TrackArtist } from "@murmur/shared/client";

/**
 * A song's credit with each artist's name linking to their page. Inside a row that's already a
 * button or link (`nested`), the names can't be links themselves, so they act as one instead.
 */
export function Credit({
  credit,
  artists,
  nested,
  onNavigate,
}: {
  credit: string;
  artists: TrackArtist[];
  nested?: boolean;
  /** Called as a name is followed, such as to close the full player. */
  onNavigate?: () => void;
}) {
  const router = useRouter();
  return (
    <>
      {creditParts(credit, artists).map((part, i) => {
        if (!part.artistId) return <span key={i}>{part.text}</span>;
        const href = `/music/artist/${part.artistId}`;
        if (!nested) {
          return (
            <Link key={i} href={href} className="credit-link" onClick={onNavigate}>
              {part.text}
            </Link>
          );
        }
        const go = (e: React.SyntheticEvent) => {
          e.preventDefault();
          e.stopPropagation();
          onNavigate?.();
          router.push(href);
        };
        return (
          <span
            key={i}
            role="link"
            tabIndex={0}
            className="credit-link"
            onClick={go}
            onKeyDown={(e) => {
              if (e.key === "Enter") go(e);
            }}
          >
            {part.text}
          </span>
        );
      })}
    </>
  );
}
