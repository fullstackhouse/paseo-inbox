import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Platform, View } from "react-native";
import { inWindow } from "../shared/diffWindow";

/** One lazily mounted part: where it is, and how to mount or unmount it. */
interface Part {
  node: RefObject<View | null>;
  mounted: boolean;
  setNear(near: boolean): void;
}

/**
 * Which parts of a screen's diffs are mounted: those near the viewport. A big PR is thousands of lines, several
 * native views each; mounting them all froze a phone for seconds, taps on Back and the tabs included.
 *
 * Parts are measured against the scroll's content view, not the window, so a scroll in flight can't skew them.
 */
export class DiffWindow {
  /** The view all parts sit in, and its top in the scroll content. */
  readonly content: RefObject<View | null> = { current: null };
  contentY = 0;
  width = 360;
  y = 0;
  height = 800;
  private readonly parts = new Set<Part>();
  private checkedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  add(part: Part): () => void {
    this.parts.add(part);
    this.checkSoon();
    return () => this.parts.delete(part);
  }

  scrolled(y: number): void {
    this.y = y;
    // A long fling mounts what it passes as it goes; small moves wait for the scroll to settle.
    if (Math.abs(y - this.checkedAt) > this.height / 4) this.check();
    else this.checkSoon();
  }

  resized(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.checkSoon();
  }

  /** After a layout change: once for every part that reports in the same moment. */
  checkSoon(): void {
    this.timer ??= setTimeout(() => this.check(), 32);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private check(): void {
    this.dispose();
    this.checkedAt = this.y;
    const content = this.content.current;
    if (!content) return;
    for (const part of this.parts) {
      part.node.current?.measureLayout(content, (_x, top, _width, height) => {
        const near = inWindow({ top: this.contentY + top, height }, this, part.mounted);
        if (near !== part.mounted) part.setNear(near);
      });
    }
  }
}

const Context = createContext<DiffWindow | null>(null);
export const DiffWindowProvider = Context.Provider;

/** The screen's window; null on web, which mounts whole diffs so the browser can select and find text across them. */
export function useDiffWindow(): DiffWindow | null {
  const [window] = useState(() => (Platform.OS === "web" ? null : new DiffWindow()));
  useEffect(() => () => window?.dispose(), [window]);
  return window;
}

/**
 * A part of a diff that is mounted only near the viewport and holds its room otherwise: `estimate` until it has been
 * drawn once, its real height after. `keep` leaves it mounted once it was, for a part with text being typed in it.
 */
export function LazyPart({ estimate, keep = false, children }: { estimate: (width: number) => number; keep?: boolean; children: () => ReactNode }) {
  const window = useContext(Context);
  const [near, setNear] = useState(false);
  const node = useRef<View>(null);
  const drawn = useRef<number | null>(null);
  const kept = useRef(keep);
  kept.current = keep;
  useEffect(() => {
    if (!window) return;
    const part: Part = {
      node,
      mounted: false,
      setNear(next) {
        if (!next && kept.current) return;
        part.mounted = next;
        setNear(next);
      },
    };
    return window.add(part);
  }, [window]);
  if (!window) return <>{children()}</>;
  return (
    // Not collapsable: Android would flatten the view away, and it has to be measured.
    <View
      ref={node}
      collapsable={false}
      onLayout={(event) => {
        if (near) drawn.current = event.nativeEvent.layout.height;
      }}
      style={near ? undefined : { height: drawn.current ?? estimate(window.width) }}
    >
      {near ? children() : null}
    </View>
  );
}
