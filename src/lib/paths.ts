// Public URLs use slugs only; database ids never appear in them.
export function providerPath(providerSlug: string) {
  return `/p/${providerSlug}`;
}

export function reviewPath(providerSlug: string, reviewSlug: string) {
  return `/p/${providerSlug}/${reviewSlug}`;
}
