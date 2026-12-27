"use client";

import { useState, type ReactNode } from "react";

/** Platform resim adresleri bir süre sonra geçersizleşir; açılmayan resmin yerine `fallback` çizilir. */
export default function SafeImage({ src, className, lazy = false, fallback }: { src: string | null; className: string; lazy?: boolean; fallback: ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // Hata sayfa etkileşime hazır olmadan oluştuysa onError kaçar.
      ref={(el) => { if (el?.complete && el.naturalWidth === 0) setBroken(src); }}
      src={src}
      alt=""
      loading={lazy ? "lazy" : undefined}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setBroken(src)}
    />
  );
}
