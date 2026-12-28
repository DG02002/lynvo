import { definePlugin, defineRule } from "@oxlint/plugins"

const comments = defineRule({
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type !== "Shebang") {
            context.report({ loc: comment.loc, message: "Remove the comment" })
          }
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
