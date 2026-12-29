const UNRATED = "NR"
const AGE_PATTERN = /\d+/

export const getContentRatingLabel = (
  contentRating: string | undefined
): string | undefined => {
  const rating = contentRating?.trim()
  if (!rating || rating.toUpperCase() === UNRATED) {
    return undefined
  }
  const age = AGE_PATTERN.exec(rating)?.[0]
  if (age === undefined || rating.includes("+")) {
    return rating
  }
  return rating.endsWith(age) ? `${rating}+` : `${rating} ${age}+`
}
