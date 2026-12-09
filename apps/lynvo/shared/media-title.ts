// Titles must normalize the same way on both sides of the comparison.
// Apostrophes join the word they sit in ("God's" is the one token "gods"),
// because release filenames drop them ("Gods") while TMDB keeps them;
// splitting there makes every apostrophe title unmatchable. Unicode
// letters survive so non-latin scripts compare at all, and latin accents
// fold so "Tokyo" still finds "Tôkyô".
export const normalizeMediaTitle = (value: string): string =>
  value
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replaceAll(/['’]/g, "")
    .replaceAll("&", " and ")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
