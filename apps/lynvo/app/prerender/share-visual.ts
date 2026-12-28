export interface ShareRow {
  readonly label: string
  readonly icon?: string
  readonly image?: string
  readonly detail?: string
}

export type ShareVisual =
  | { readonly kind: "home" }
  | { readonly kind: "chart" }
  | { readonly kind: "code" }
  | { readonly kind: "title" }
  | { readonly kind: "cover"; readonly source: string }
  | { readonly kind: "screenshot"; readonly source: string }
  | {
      readonly kind: "rows"
      readonly icon: string
      readonly title: string
      readonly rows: ReadonlyArray<ShareRow>
    }
