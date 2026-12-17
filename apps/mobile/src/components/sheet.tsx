import { useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Modal, Pressable, type ScrollViewInstance, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, ScrollView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { apiPaths, type HiddenChange, removeConfirm } from "@murmur/shared/client";
import { selectHaptic } from "@/lib/haptics";
import { hide, useCanHideAndLike } from "@/lib/hidden";
import { fonts, useTheme } from "@/theme";
import { Cover } from "./cover";
import { CheckIcon, ChevronIcon } from "./icons";
import { type SortableScroll, SortableScrollProvider } from "./sortable-list";
import { Toaster, useToastLayer } from "./toast";
import { Button, InSheet, Text } from "./ui";

/**
 * "Are you sure?" for actions that delete something, centred like the web's on a phone: optional
 * pictures of what it's about, the title, a muted line, then the action full width over Cancel.
 */
export function ConfirmSheet({
  open,
  title,
  message,
  confirmLabel,
  danger,
  art,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  /** The confirm button in the danger colour, for removing something. */
  danger?: boolean;
  /** Above the title, e.g. the covers of the books being removed. */
  art?: React.ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  return (
    <Sheet open={open} onClose={onClose}>
      <View accessibilityRole="alert" style={{ alignItems: "center", paddingHorizontal: 12, paddingTop: 12 }}>
        {art ? <View style={{ marginBottom: 16 }}>{art}</View> : null}
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 28, color: t.text, textAlign: "center" }}>{title}</Text>
        {message ? (
          <Text style={{ marginTop: 6, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: t.muted, textAlign: "center", maxWidth: 320 }}>{message}</Text>
        ) : null}
        <Button
          label={confirmLabel}
          kind={danger ? "danger" : "primary"}
          onPress={() => {
            onClose();
            onConfirm();
          }}
          style={{ alignSelf: "stretch", marginTop: 22 }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={({ pressed }) => ({ alignSelf: "stretch", height: 48, marginTop: 6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: t.text }}>Cancel</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

type BookLike = { id: string; title: string; coverHash: string | null; coverColor?: string | null };

/** The covers of up to three books, overlapping. */
export const BookCoverStack = ({ books, size }: { books: BookLike[]; size?: number }) => (
  <CoverStack
    size={size}
    covers={books.map((b) => ({ key: b.id, path: b.coverHash ? apiPaths.coverUrl(b.id, b.coverHash, 200) : null, title: b.title, color: b.coverColor }))}
  />
);

/** Remove from library's confirm, for one book or several; `onConfirm` runs once it's closed. */
export function RemoveBooksSheet({ open, books, onConfirm, onClose }: { open: boolean; books: BookLike[]; onConfirm: () => void; onClose: () => void }) {
  const c = removeConfirm(books.length, "book", books.length === 1 ? books[0]!.title : undefined);
  return (
    <ConfirmSheet
      open={open}
      title={c.title}
      message={c.message}
      confirmLabel={c.action}
      danger
      art={books.length ? <BookCoverStack books={books} /> : null}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

/** Up to three covers overlapping, for a confirm or edit about several books. */
function CoverStack({ covers, size = 56 }: { covers: { key: string; path: string | null; title: string; color?: string | null }[]; size?: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row" }}>
      {covers.slice(0, 3).map((c, i) => (
        <View key={c.key} style={{ marginLeft: i ? -Math.round(size * 0.54) : 0, borderRadius: 10, borderWidth: 3, borderColor: t.surface }}>
          <Cover path={c.path} title={c.title} color={c.color} size={size} radius={8} />
        </View>
      ))}
    </View>
  );
}

/** Confirmation for removing one download from the phone. */
export function RemoveDownloadSheet({ open, title, onConfirm, onClose }: { open: boolean; title: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmSheet
      open={open}
      title="Remove download?"
      message={`${title} will be deleted from this phone. It stays on the server, so you can download it again.`}
      confirmLabel="Remove"
      danger
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

const SheetScroll = Animated.createAnimatedComponent(ScrollView);
/** How far a pull, or how fast a flick, closes the sheet. */
const CLOSE_DISTANCE = 120;
const CLOSE_VELOCITY = 900;

/**
 * A bottom sheet. Every menu, form and dialog uses it, so they all drag and look alike; never a
 * hand-made Modal. Tapping outside, Back, or dragging it down closes it.
 * The drag works anywhere on the sheet: while its list is scrolled down, pulling scrolls the
 * list back first, and the sheet follows once it's at the top.
 */
export function Sheet({
  open,
  onClose,
  title,
  head,
  keepInView,
  foot,
  tall,
  noScrollbar,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** Drawn in place of the title, for a heading with a count or an action beside it. */
  head?: React.ReactNode;
  /**
   * A row to have in view when the sheet opens, e.g. the current chapter. The list only starts
   * scrolled when the row would be out of sight, since a scrolled list spends the start of a
   * pull scrolling back before the sheet follows.
   */
  keepInView?: { top: number; height: number };
  /** Stays under the list, for the sheet's main button. */
  foot?: React.ReactNode;
  /** Always full height, for a sheet with tabs, so switching tabs doesn't make it jump. */
  tall?: boolean;
  /** For a long list that reads as a list, like chapters. */
  noScrollbar?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useAnimatedRef<ScrollViewInstance>();
  const keyboard = useKeyboardHeight();
  const listY = useSharedValue(0);
  // So a SortableList in the sheet can scroll it while a row is dragged near its edges.
  const viewport = useSharedValue(0);
  const content = useSharedValue(0);
  const sortable: SortableScroll = { ref: scroll as unknown as SortableScroll["ref"], offset: listY, viewport, content };
  /** Where the list starts within the sheet, and whether the current pull started on it. */
  const listTop = useSharedValue(0);
  const inList = useSharedValue(false);
  // On the UI thread, so the sheet takes over the same frame the list reaches its top.
  const onScroll = useAnimatedScrollHandler((e) => {
    listY.set(e.contentOffset.y);
  });
  /** How far the sheet sits below its resting place; starts off screen and slides in. */
  const drag = useSharedValue(Dimensions.get("window").height);
  const height = useSharedValue(0);
  /** The pull already spent scrolling the list back to its top. */
  const spent = useSharedValue(0);
  const speed = useSharedValue(0);
  // The sheet animates itself (the modal's own slide would move the backdrop too), so it stays
  // mounted after `open` turns false until it has slid away.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const toastLayer = useToastLayer(mounted);
  // The slide in waits until the sheet has been measured, then starts just below the screen's
  // edge. From the full screen height, a short sheet would spend half the slide out of sight and
  // then pop up.
  const waiting = useRef(false);
  const measured = useRef(false);
  const slideIn = (h: number) => {
    waiting.current = false;
    drag.set(h + 40);
    drag.set(withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }));
  };
  // Once both the list and its contents are measured, scroll just far enough to centre the
  // row, and only if it's out of sight.
  const fit = useRef({ view: 0, content: 0, done: false });
  const bringIntoView = () => {
    const { view, content, done } = fit.current;
    if (done || !keepInView || !view || !content) return;
    fit.current.done = true;
    const { top, height } = keepInView;
    if (top + height <= view) return;
    scroll.current?.scrollTo({ y: Math.min(content - view, top + height / 2 - view / 2), animated: false });
  };
  const closed = () => {
    measured.current = false;
    fit.current = { view: 0, content: 0, done: false };
    setMounted(false);
  };

  useEffect(() => {
    if (open) {
      listY.set(0);
      if (measured.current) slideIn(height.get());
      else waiting.current = true;
    } else {
      const off = (height.get() || Dimensions.get("window").height) + 40;
      drag.set(withTiming(off, { duration: 200, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) scheduleOnRN(closed);
      }));
    }
    // slideIn and closed only touch refs and shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, drag, listY, height]);

  const pan = usePanGesture({
    activeOffsetY: [-12, 12],
    failOffsetX: [-24, 24],
    onActivate: (e) => {
      spent.set(0);
      // Where the finger went down: the handle and title, or the list.
      inList.set(e.y - e.translationY >= listTop.get());
    },
    onUpdate: (e) => {
      speed.set(e.velocityY);
      // A pull on the handle or title always moves the sheet; one on the list scrolls it back first.
      if (inList.get() && listY.get() > 0) {
        spent.set(e.translationY);
        drag.set(0);
        return;
      }
      drag.set(Math.max(0, e.translationY - spent.get()));
    },
    onFinalize: () => {
      const pulled = drag.get();
      if (pulled > 0 && (pulled > CLOSE_DISTANCE || speed.get() > CLOSE_VELOCITY)) {
        drag.set(withTiming(height.get() + 40, { duration: 180 }, () => scheduleOnRN(onClose)));
      } else if (pulled > 0) {
        drag.set(withTiming(0, { duration: 180 }));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  // The backdrop fades with the sheet: in as it slides up, out as it's dragged or slides away.
  const screen = Dimensions.get("window").height;
  const backdropStyle = useAnimatedStyle(() => {
    const span = height.value || screen;
    return { opacity: 1 - Math.min(1, drag.value / span) };
  });

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={{ flex: 1, justifyContent: "flex-end" }}>
        {/* Behind the whole sheet, not just above it, so dragging the sheet down uncovers dimmed screen. */}
        <Animated.View style={[{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.5)" }, backdropStyle]}>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1 }} />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              height.set(h);
              measured.current = true;
              if (waiting.current) slideIn(h);
            }}
            style={[
              {
                ...(tall ? { height: "80%" } : { maxHeight: "80%" }),
                backgroundColor: t.surface,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                paddingTop: 10,
                paddingBottom: Math.max(insets.bottom, keyboard) + 12,
              },
              sheetStyle,
            ]}
          >
            {/* The list starts where the handle and title end. */}
            <View onLayout={(e) => listTop.set(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
              <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: t.track, marginBottom: 10 }} />
              {head ? (
                <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>{head}</View>
              ) : title ? (
                <Text variant="heading" numberOfLines={2} style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
                  {title}
                </Text>
              ) : null}
            </View>
            <SheetScroll
              contentContainerStyle={{ paddingHorizontal: 8 }}
              showsVerticalScrollIndicator={!noScrollbar}
              // A tap on a result works straight away instead of first only closing the keyboard.
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={(_, h) => {
                content.set(h);
                fit.current.content = h;
                bringIntoView();
              }}
              onLayout={(e) => {
                viewport.set(e.nativeEvent.layout.height);
                fit.current.view = e.nativeEvent.layout.height;
                bringIntoView();
              }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              simultaneousWith={pan}
              ref={scroll}
            >
              <SortableScrollProvider value={sortable}>
                <InSheet.Provider value>{children}</InSheet.Provider>
              </SortableScrollProvider>
            </SheetScroll>
            {foot ? <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>{foot}</View> : null}
          </Animated.View>
        </GestureDetector>
        <Toaster layer={toastLayer} />
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * The keyboard's height, 0 while it's down. Screens draw edge to edge, so Android doesn't resize
 * them for the keyboard: sheets lift themselves by this, and lists pad their end with it.
 */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setHeight(Dimensions.get("screen").height - e.endCoordinates.screenY));
    const hide = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/**
 * An item's menu on a card: mounted on long press, and unmounted once the menu and anything it
 * opened (Edit, Match) have closed and slid away, so idle cards carry none of it.
 */
export function useCardMenu() {
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  return {
    shown,
    open,
    show: () => {
      setShown(true);
      setOpen(true);
    },
    close: () => setOpen(false),
    idle: () => setShown(false),
  };
}

/** Calls `onIdle` a moment after nothing in a menu is open, once the last sheet has slid away. */
export function useMenuIdle(busy: boolean, onIdle: (() => void) | undefined) {
  useEffect(() => {
    if (busy || !onIdle) return;
    const timer = setTimeout(onIdle, 400);
    return () => clearTimeout(timer);
  }, [busy, onIdle]);
}

/** A line between a menu's groups, e.g. before the admin items. */
export function SheetDivider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.line, marginVertical: 6, marginHorizontal: 12 }} />;
}

/**
 * A menu's last item, after a divider: hides the book, album, artist, movie or show from your
 * lists. From the item's own page, `onHidden` takes you back once it's done.
 */
export function HideItem({
  kind,
  id,
  title,
  onClose,
  onHidden,
  divider = true,
}: HiddenChange & { title: string; onClose: () => void; onHidden?: () => void; divider?: boolean }) {
  if (!useCanHideAndLike()) return null;
  return (
    <>
      {divider ? <SheetDivider /> : null}
      <SheetItem
        label="Hide"
        onPress={() => {
          onClose();
          hide({ kind, id }, title, onHidden);
        }}
      />
    </>
  );
}

/** A SheetItem's height, for `keepInView`. */
export const SHEET_ROW = 52;

export function SheetItem({
  label,
  onPress,
  active,
  accent,
  danger,
  disabled,
  hint,
  value,
  chevron,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  /** The label in the accent, for the item that makes something new (New playlist). */
  accent?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** A short line under the label. */
  hint?: string;
  /** What it's set to, on the right. */
  value?: string;
  /** Opens another sheet. */
  chevron?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={() => {
        // A choice among several (a sort, a sleep timer, a quality), as a chip gives.
        if (active === false) selectHaptic();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: SHEET_ROW,
        paddingHorizontal: 12,
        paddingVertical: hint ? 8 : 0,
        gap: 12,
        borderRadius: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: pressed ? t.surface2 : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <View style={{ flexShrink: 1, gap: 2 }}>
        <Text style={{ fontFamily: active ? fonts.bold : fonts.medium, fontSize: 16, color: danger ? t.danger : active || accent ? t.accent : t.text }}>
          {label}
        </Text>
        {hint ? <Text variant="small">{hint}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 }}>
        {value ? <Text variant="small">{value}</Text> : null}
        {active ? <CheckIcon size={20} color={t.accent} /> : null}
        {chevron ? <ChevronIcon size={18} color={t.faint} /> : null}
      </View>
    </Pressable>
  );
}
