import { Platform } from "react-native";

export interface PastedImageItem {
  readonly id: string;
  readonly mimeType: string;
  readonly base64: string;
  readonly previewUri: string;
  readonly name: string;
}

const IMAGE_EXT_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};

function resolveImageMime(file: File): string | null {
  if (file.type && file.type.startsWith("image/")) {
    return file.type;
  }
  const lower = (file.name || "").toLowerCase();
  for (const [ext, mime] of Object.entries(IMAGE_EXT_MIME)) {
    if (lower.endsWith(ext)) return mime;
  }
  return null;
}

function readBlobAsImageItem(
  blob: Blob,
  mimeType: string,
  name: string,
  index: number,
): Promise<PastedImageItem | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (!result || commaIdx < 0) {
        resolve(null);
        return;
      }
      const base64 = result.slice(commaIdx + 1);
      if (!base64) {
        resolve(null);
        return;
      }
      resolve({
        id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        mimeType,
        base64,
        previewUri: result,
        name: name || `image-${index + 1}.png`,
      });
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function filesToImages(files: readonly { file: File; mimeType: string }[]): Promise<PastedImageItem[]> {
  const parsed = await Promise.all(
    files.map((entry, i) => readBlobAsImageItem(entry.file, entry.mimeType, entry.file.name, i)),
  );
  return parsed.filter((item): item is PastedImageItem => item !== null);
}

function collectClipboardImageFiles(clipboard: DataTransfer): { file: File; mimeType: string }[] {
  const collected: { file: File; mimeType: string }[] = [];
  const seen = new Set<string>();

  const addFile = (file: File | null | undefined) => {
    if (!file) return;
    const mimeType = resolveImageMime(file);
    if (!mimeType) return;
    const key = `${file.name}:${file.size}:${mimeType}`;
    if (seen.has(key)) return;
    seen.add(key);
    collected.push({ file, mimeType });
  };

  if (clipboard.items && clipboard.items.length > 0) {
    for (let i = 0; i < clipboard.items.length; i += 1) {
      const item = clipboard.items[i];
      if (item && item.kind === "file") {
        addFile(item.getAsFile());
      }
    }
  }

  if (clipboard.files && clipboard.files.length > 0) {
    for (let i = 0; i < clipboard.files.length; i += 1) {
      addFile(clipboard.files[i]);
    }
  }

  return collected;
}

async function readNavigatorClipboardImages(): Promise<PastedImageItem[]> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.read) {
    return [];
  }
  try {
    const items = await navigator.clipboard.read();
    const results: PastedImageItem[] = [];
    let idx = 0;
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith("image/"));
      if (!imageType) continue;
      const blob = await item.getType(imageType);
      const parsed = await readBlobAsImageItem(blob, imageType, `clipboard-${idx + 1}.png`, idx);
      idx += 1;
      if (parsed) results.push(parsed);
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Listens for clipboard image paste on Web in capture phase when the drawer is mounted
 * (and focus is not inside an external input outside the drawer).
 */
export function subscribePasteImages(
  getContainer: () => unknown,
  onImages: (images: readonly PastedImageItem[]) => void,
): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return () => {};
  }

  const handlePaste = (event: ClipboardEvent) => {
    const container = getContainer() as HTMLElement | null;
    const activeEl = document.activeElement;
    if (
      container &&
      activeEl &&
      (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA") &&
      typeof container.contains === "function" &&
      !container.contains(activeEl)
    ) {
      return;
    }

    const clipboard = event.clipboardData;
    if (!clipboard) {
      void readNavigatorClipboardImages().then((imgs) => {
        if (imgs.length > 0) onImages(imgs);
      });
      return;
    }

    const imageFiles = collectClipboardImageFiles(clipboard);
    if (imageFiles.length > 0) {
      event.preventDefault();
      void filesToImages(imageFiles).then((items) => {
        if (items.length > 0) onImages(items);
      });
      return;
    }

    // Fallback: if clipboard has no plain text and no DataTransfer image files, check async clipboard API
    const plainText = clipboard.getData("text/plain");
    if (!plainText) {
      void readNavigatorClipboardImages().then((imgs) => {
        if (imgs.length > 0) onImages(imgs);
      });
    }
  };

  document.addEventListener("paste", handlePaste, true);
  return () => {
    document.removeEventListener("paste", handlePaste, true);
  };
}

export interface RelativeRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly containerWidth: number;
  readonly containerHeight: number;
}

/**
 * Measures a Web element's bounding rect relative to a container element.
 * Returns null on native platforms.
 */
export function measureRelativeRect(target: unknown, container: unknown): RelativeRect | null {
  if (Platform.OS !== "web") return null;
  const el = target as { getBoundingClientRect?: () => DOMRect } | null;
  const root = container as { getBoundingClientRect?: () => DOMRect } | null;
  if (
    !el ||
    !root ||
    typeof el.getBoundingClientRect !== "function" ||
    typeof root.getBoundingClientRect !== "function"
  ) {
    return null;
  }
  const r = el.getBoundingClientRect();
  const c = root.getBoundingClientRect();
  return {
    left: r.left - c.left,
    top: r.top - c.top,
    width: r.width,
    height: r.height,
    containerWidth: c.width,
    containerHeight: c.height,
  };
}

/**
 * Opens a native file picker for images on Web. No-op on non-web platforms.
 */
export function pickWebImages(onImages: (images: readonly PastedImageItem[]) => void): void {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return;
  }

  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.style.display = "none";

  const cleanup = () => {
    input.remove();
  };

  input.onchange = () => {
    const rawFiles = input.files;
    if (rawFiles && rawFiles.length > 0) {
      const resolved: { file: File; mimeType: string }[] = [];
      for (let i = 0; i < rawFiles.length; i += 1) {
        const f = rawFiles[i];
        if (!f) continue;
        const mimeType = resolveImageMime(f);
        if (mimeType) resolved.push({ file: f, mimeType });
      }
      void filesToImages(resolved).then((items) => {
        if (items.length > 0) onImages(items);
        cleanup();
      });
    } else {
      cleanup();
    }
  };

  document.body.appendChild(input);
  input.click();
}

/**
 * Listens for mouse middle-click (button === 1) on a Web element and prevents
 * Chromium's default autoscroll behavior. No-op on non-web platforms.
 */
export function subscribeMiddleClick(target: unknown, onMiddleClick: () => void): () => void {
  if (Platform.OS !== "web") {
    return () => {};
  }
  const node = target as {
    addEventListener?: (
      type: string,
      listener: (evt: MouseEvent) => void,
      options?: { passive?: boolean },
    ) => void;
    removeEventListener?: (type: string, listener: (evt: MouseEvent) => void) => void;
  } | null;
  if (!node || typeof node.addEventListener !== "function") {
    return () => {};
  }

  const handleMouseDown = (evt: MouseEvent) => {
    if (evt.button === 1) {
      evt.preventDefault();
    }
  };

  const handleAuxClick = (evt: MouseEvent) => {
    if (evt.button !== 1) return;
    evt.preventDefault();
    evt.stopPropagation();
    onMiddleClick();
  };

  node.addEventListener("mousedown", handleMouseDown, { passive: false });
  node.addEventListener("auxclick", handleAuxClick);
  return () => {
    node.removeEventListener?.("mousedown", handleMouseDown);
    node.removeEventListener?.("auxclick", handleAuxClick);
  };
}

/**
 * Listens for Escape key on Web (ignoring active IME composition and inputs
 * outside `getAllowedContainer`). No-op on non-web platforms.
 */
export function subscribeEscapeKey(
  getAllowedContainer: () => unknown,
  onEscape: () => void,
): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return () => {};
  }

  const handleKeyDown = (evt: KeyboardEvent) => {
    if (evt.key !== "Escape") return;
    if (evt.isComposing || evt.keyCode === 229) return;
    const activeEl = document.activeElement;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")
    ) {
      const container = getAllowedContainer() as HTMLElement | null;
      if (!container || typeof container.contains !== "function" || !container.contains(activeEl)) {
        return;
      }
    }
    evt.preventDefault();
    onEscape();
  };

  document.addEventListener("keydown", handleKeyDown);
  return () => {
    document.removeEventListener("keydown", handleKeyDown);
  };
}
