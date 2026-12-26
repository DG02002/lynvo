import { relative, resolve } from "node:path"

import { definePlugin, defineRule } from "@oxlint/plugins"

import limits from "./comment-ratchet.json" with { type: "json" }

const budget = new Map<string, number>(Object.entries(limits))
const comments = defineRule({
  create(context) {
    return {
      Program(node) {
        const path = relative(
          resolve(import.meta.dirname, "../../.."),
          context.physicalFilename
        ).replaceAll("\\", "/")
        const count = context.sourceCode.getAllComments().length
        const limit = budget.get(path) ?? 0
        if (count > limit) {
          context.report({
            node,
            message: `Comment count ${count} exceeds ${limit}`,
          })
        }
      },
    }
  },
})
const suppressions = defineRule({
  create(context) {
    return {
      Program(node) {
        for (const comment of context.sourceCode.getAllComments()) {
          if (
            /\b(?:oxlint-disable|eslint-disable|@?ts-ignore|@?ts-expect-error|@?ts-nocheck)\b/u.test(
              comment.value
            )
          ) {
            context.report({
              node,
              loc: comment.loc,
              message: "Remove the suppression and resolve the diagnostic",
            })
          }
        }
      },
    }
  },
})
export default definePlugin({
  meta: { name: "lynvo" },
  rules: { "no-comments": comments, "no-suppression-comments": suppressions },
})
