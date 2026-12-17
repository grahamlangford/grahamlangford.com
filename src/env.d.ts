// Globals the is:inline scripts set: they run unbundled, so they can't share modules.
interface Window {
  // Set before paint by Layout.astro, read by theme.ts.
  __theme?: { value: string };
  // The post page's lightbox, closed on a client-side navigation.
  __closeLightbox?: (() => void) | null;
  __lightboxSwapBound?: boolean;
}
