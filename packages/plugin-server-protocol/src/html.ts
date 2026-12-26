const LATIN_1 =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml"
const NAMED = new Map([
  ...LATIN_1.split(" ").map((name, index): [string, string] => [
    name,
    String.fromCodePoint(160 + index),
  ]),
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["ndash", "–"],
  ["mdash", "—"],
  ["lsquo", "‘"],
  ["rsquo", "’"],
  ["sbquo", "‚"],
  ["ldquo", "“"],
  ["rdquo", "”"],
  ["bdquo", "„"],
  ["hellip", "…"],
  ["bull", "•"],
  ["trade", "™"],
  ["euro", "€"],
  ["rarr", "→"],
  ["larr", "←"],
  ["times", "×"],
  ["OElig", "Œ"],
  ["oelig", "œ"],
  ["Scaron", "Š"],
  ["scaron", "š"],
  ["Yuml", "Ÿ"],
])
const WINDOWS_1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ"

const fromCodePoint = (codePoint: number): string => {
  if (codePoint >= 0x80 && codePoint <= 0x9f) {
    return WINDOWS_1252.charAt(codePoint - 0x80)
  }
  const invalid =
    codePoint === 0 ||
    codePoint > 0x10_ff_ff ||
    (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff)
  return invalid ? "\ufffd" : String.fromCodePoint(codePoint)
}

export const decodeHtmlEntities = (input: string): string =>
  input.replaceAll(
    /&(?:#x([0-9a-f]{1,8})|#(\d{1,8})|([a-z][a-z0-9]{1,30}));/gi,
    (
      match: string,
      ...[hex, decimal, name]: [string | undefined, string | undefined, string]
    ) => {
      if (hex) {
        return fromCodePoint(Number.parseInt(hex, 16))
      }
      if (decimal) {
        return fromCodePoint(Number.parseInt(decimal, 10))
      }
      return NAMED.get(name) ?? match
    }
  )

interface HtmlElement {
  readonly tagName: string
  getAttribute(name: string): string | null
  onEndTag(handler: () => void): void
}
interface HtmlHandler {
  element?(element: HtmlElement): void
  text?(chunk: { text: string; lastInTextNode: boolean }): void
}
interface Rewriter {
  on(selector: string, handler: HtmlHandler): Rewriter
  transform(input: Response): Response
}
declare const HTMLRewriter: new () => Rewriter

export async function collectHtml(
  html: string,
  handlers: Readonly<Record<string, HtmlHandler>>
): Promise<void> {
  const rewriter = new HTMLRewriter()
  for (const [selector, handler] of Object.entries(handlers)) {
    rewriter.on(selector, handler)
  }
  const response = new Response(html, {
    headers: { "content-type": "text/html;charset=utf-8" },
  })
  await rewriter.transform(response).arrayBuffer()
}
