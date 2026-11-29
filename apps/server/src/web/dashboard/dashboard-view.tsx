"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  adsLine,
  apiPaths,
  type DashboardDto,
  type DashboardPlaying,
  DISK_ALMOST_FULL,
  duration,
  formatSize,
  localDay,
  plural,
  STATS_KIND_LABEL,
  STATS_KINDS,
  STATS_PERIOD_CHOICES,
  type StatsKind,
  type StatsPeriod,
  timeAgo,
  upFor,
} from "@murmur/shared/client";
import { api } from "../api";
import { Cover } from "../cover";
import { TopItems } from "../profile/stats";
import { Chip, Chips, CountPill, NestedHead, SectionTitle, Setting, SettingLink, SettingsGroup } from "../ui";
import { IncompleteRow } from "./incomplete";

/** Playing now moves on its own, so the page asks again this often. */
const REFRESH_MS = 30_000;

const color = (kind: StatsKind) => `var(--stat-${kind})`;
const PLAYING_KIND: Record<DashboardPlaying["kind"], StatsKind> = { book: "book", episode: "episode", song: "music", video: "watch" };

function useDashboard(period: StatsPeriod) {
  const [dto, setDto] = useState<DashboardDto | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      api<DashboardDto>(apiPaths.dashboard({ period, today: localDay(), tz: String(-new Date().getTimezoneOffset()) })).then(
        (d) => {
          if (!live) return;
          setDto(d);
          setFailed(false);
        },
        () => live && setFailed(true),
      );
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS);
    // Coming back to the tab shows what's playing now, not what was playing when it was left.
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [period]);
  // Another period's numbers stay up until this one's arrive, so nothing jumps.
  return { dto, failed };
}

/** Admins only: who's using the server, what they're playing, and how the server is doing. */
export function DashboardView() {
  const [period, setPeriod] = useState<StatsPeriod>("week");
  const { dto, failed } = useDashboard(period);
  return (
    <div className="dash">
      <NestedHead title="Dashboard" fallback="/you/server" backOnPhoneOnly />
      <Chips kind="tabs" label="Period">
        {STATS_PERIOD_CHOICES.map((x) => (
          <Chip key={x.id} selected={period === x.id} onClick={() => setPeriod(x.id)}>
            {x.label}
          </Chip>
        ))}
      </Chips>
      {failed ? <p className="small error dash-failed">{dto ? "Couldn't refresh. These numbers may be out of date." : "Couldn't load the dashboard."}</p> : null}
      {dto ? <Body dto={dto} /> : null}
    </div>
  );
}

function Body({ dto }: { dto: DashboardDto }) {
  const now = Date.now();
  const period = STATS_PERIOD_CHOICES.find((p) => p.id === dto.period)!;
  const lib = dto.library;
  const router = useRouter();
  return (
    <div className="dash-body">
      <div className="dash-tiles">
        <div className="dash-tile">
          <span className="eyebrow">{period.this}</span>
          <span className="dash-big">{duration(dto.totalSec) || "0m"}</span>
          {dto.totalSec ? (
            <>
              <span className="dash-split" aria-hidden="true">
                {STATS_KINDS.map((k) => (dto.split[k] ? <span key={k} style={{ flexGrow: dto.split[k], background: color(k) }} /> : null))}
              </span>
              <span className="dash-key">
                {STATS_KINDS.map((k) =>
                  dto.split[k] ? (
                    <span key={k}>
                      <span className="stats-dot small" style={{ background: color(k) }} />
                      {STATS_KIND_LABEL[k]} {duration(dto.split[k])}
                    </span>
                  ) : null,
                )}
              </span>
            </>
          ) : null}
        </div>
        <div className="dash-tile">
          <span className="eyebrow">People active</span>
          <span className="dash-big">
            {dto.peopleActive} of {dto.people.length}
          </span>
        </div>
        <div className="dash-tile">
          <span className="eyebrow">Library</span>
          <span className="dash-big">{plural(lib.books, "book")}</span>
          {lib.albums || lib.movies || lib.shows ? (
            <span className="muted small">
              {[lib.albums ? plural(lib.albums, "album") : null, lib.movies ? plural(lib.movies, "movie") : null, lib.shows ? plural(lib.shows, "show") : null]
                .filter(Boolean)
                .join(", ")}
            </span>
          ) : null}
          {lib.podcasts ? <span className="muted small">{plural(lib.podcasts, "podcast")} followed</span> : null}
        </div>
        {dto.cache ? (
          <div className="dash-tile">
            <span className="eyebrow">Episode cache</span>
            <span className="dash-big">{formatSize(dto.cache.usedBytes)}</span>
            <Bar parts={[{ part: dto.cache.usedBytes / dto.cache.maxBytes, className: "accent" }]} />
            <span className="muted small">of {formatSize(dto.cache.maxBytes)}</span>
          </div>
        ) : null}
      </div>

      <section className="dash-section">
        <h2 className="section-title">
          Playing now {dto.playing.length ? <CountPill count={dto.playing.length} /> : null}
        </h2>
        {dto.playing.length ? (
          <div className="dash-rows">
            {dto.playing.map((p) => (
              <div key={p.username} className="dash-playing">
                <Cover src={p.cover} color={null} title={p.title} className={`dash-cover${p.kind === "video" ? " poster" : ""}`} />
                <span className="dash-text">
                  <span className="dash-title">{p.title}</span>
                  <span className="muted small dash-sub">{p.sub ? `${p.username}, ${p.sub}` : p.username}</span>
                </span>
                <span className="dash-device">
                  <span className="muted small">{p.device}</span>
                  {p.progress != null ? <Bar parts={[{ part: p.progress, color: color(PLAYING_KIND[p.kind]) }]} thin /> : null}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted small">Nothing playing.</p>
        )}
      </section>

      {dto.disks.length ? (
        <section className="dash-section">
          <h2 className="section-title">Storage</h2>
          <div className="dash-rows">
            {dto.disks.map((d) => {
              const used = d.totalBytes ? d.usedBytes / d.totalBytes : 0;
              const full = used >= DISK_ALMOST_FULL;
              const murmur = d.totalBytes ? d.murmurBytes / d.totalBytes : 0;
              return (
                <div key={d.label} className="dash-disk">
                  <div className="dash-disk-head">
                    <span className="dash-title">{d.label}</span>
                    <span className={`small dash-num ${full ? "error" : "muted"}`}>
                      {full ? "Almost full, " : ""}
                      {formatSize(d.usedBytes)} of {formatSize(d.totalBytes)}, {Math.round(used * 100)}%
                    </span>
                  </div>
                  <Bar parts={[{ part: Math.max(0, used - murmur), className: "other" }, { part: murmur, className: "accent" }]} />
                </div>
              );
            })}
          </div>
          <div className="dash-key">
            <span>
              <span className="dash-swatch accent" />
              Murmur
            </span>
            <span>
              <span className="dash-swatch other" />
              Everything else
            </span>
          </div>
        </section>
      ) : null}

      {dto.incomplete.count ? (
        <section className="dash-section">
          <SectionTitle title="Incomplete albums" count={dto.incomplete.count} noun="album" onOpen={() => router.push("/dashboard/incomplete")} />
          <div className="dash-rows">
            {dto.incomplete.albums.map((a) => (
              <IncompleteRow key={a.album.id} item={a} />
            ))}
          </div>
        </section>
      ) : null}

      <div className="dash-columns">
        <section className="dash-section">
          <h2 className="section-title">People</h2>
          <div className="dash-rows">
            {dto.people.map((p) => (
              <div key={p.id} className="dash-row">
                <span className="dash-text">
                  <span className="dash-title">{p.username}</span>
                  <span className="muted small">{p.playing ? "Playing now" : p.lastSeenAt ? `Last seen ${lower(timeAgo(p.lastSeenAt, now))}` : "Never signed in"}</span>
                </span>
                <span className="muted small dash-num">{p.sec ? duration(p.sec) : "None"}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="dash-section">
          <h2 className="section-title">Recent activity</h2>
          {dto.activity.length ? (
            <div className="dash-rows">
              {dto.activity.map((a) => (
                <div key={`${a.at}:${a.text}`} className="dash-row">
                  <span className="dash-activity">{a.text}</span>
                  <span className="muted small dash-num">{timeAgo(a.at, now)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">Nothing in the last two weeks.</p>
          )}
        </section>
      </div>

      <TopItems stats={dto} picked={null} kinds={STATS_KINDS} />

      <SettingsGroup label="Server">
        <Setting title="Version">
          <span className="setting-value">{dto.server.version}</span>
        </Setting>
        <Setting title="Up for">
          <span className="setting-value">{upFor(dto.server.upSec)}</span>
        </Setting>
        <Setting title="Library scans">
          <span className={`setting-value${dto.server.scanError ? " error" : ""}`}>
            {dto.server.scansRunning ? "Scanning" : (dto.server.scanError ?? "Up to date")}
          </span>
        </Setting>
        <Setting title="Ad detection">
          <span className={`setting-value${dto.server.ads === "error" || dto.server.ads === "missing" ? " error" : ""}`}>{adsLine(dto.server.ads, dto.server.adsQueued)}</span>
        </Setting>
        {dto.server.video ? (
          <Setting title="Video add-on">
            <span className={`setting-value${dto.server.video.ok ? "" : " error"}`}>{dto.server.video.text}</span>
          </Setting>
        ) : null}
        <Setting title="Database">
          <span className="setting-value">{formatSize(dto.server.dbBytes)}</span>
        </Setting>
        <SettingLink title="Server settings" href="/you/server" />
      </SettingsGroup>
    </div>
  );
}

/** A thin track with parts filled from the left: a share of 0 to 1 each. */
function Bar({ parts, thin }: { parts: Array<{ part: number; className?: string; color?: string }>; thin?: boolean }) {
  return (
    <span className={`dash-bar${thin ? " thin" : ""}`} aria-hidden="true">
      {parts.map((p, i) =>
        p.part > 0 ? (
          <span key={i} className={p.className} style={{ width: `${Math.min(1, p.part) * 100}%`, background: p.color }} />
        ) : null,
      )}
    </span>
  );
}

/** "Yesterday" and "Just now" mid-sentence; a weekday or date keeps its capital. */
const lower = (s: string) => (s === "Yesterday" || s === "Just now" ? s.toLowerCase() : s);
