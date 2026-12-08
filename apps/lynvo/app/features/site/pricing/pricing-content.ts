// The Free plan figures shown on the home page, the pricing page, and in the
// pricing FAQ. Change limits here so every page states the same numbers.
export const FREE_PLAN = {
  priceRupeesPerMonth: 0,
  storageMegabytes: 3,
  savedLinks: 1000,
  largestSavedLinkKilobytes: 256,
  savedLinkRetentionOptionsDays: [7, 15, 30],
  savedLinkRetentionDays: 30,
  inactiveAccountDeletionDays: 90,
  pluginServerMonthlyRequests: 200,
  pluginServerDailyRequests: 30,
} as const

const planCountFormatter = new Intl.NumberFormat("en-US")

export const formatPlanCount = (value: number) =>
  planCountFormatter.format(value)

export const pricingFaqs = [
  {
    value: "storage-cap",
    question: `What counts toward the Free plan’s ${FREE_PLAN.storageMegabytes} MB storage limit?`,
    answer: `Saved links and everything inside them count toward the ${FREE_PLAN.storageMegabytes} MB limit. Linked video files are not stored by Lynvo and do not count toward it. Each saved-link record can use up to ${FREE_PLAN.largestSavedLinkKilobytes} KB, and the plan allows up to ${formatPlanCount(FREE_PLAN.savedLinks)} saved links.`,
  },
  {
    value: "lynvo-plugin-operation",
    question: "What counts as a Lynvo Plugin Server request?",
    answer: `One use means one link opened through the Lynvo Plugin Server. The ${FREE_PLAN.pluginServerMonthlyRequests}-request monthly allowance and ${FREE_PLAN.pluginServerDailyRequests}-request daily limit are shared across all Lynvo Plugins, including Direct Media. Browsing Lynvo, opening Settings, and using a Custom Plugin Server do not use this allowance.`,
  },
  {
    value: "limit-reached",
    question: "What happens after a Lynvo Plugin Server limit is reached?",
    answer:
      "New Lynvo Plugin Server requests remain unavailable until the applicable daily or monthly limit resets. Saved links, Settings, and Custom Plugin Servers remain available.",
  },
  {
    value: "operating-systems",
    question: "Where can Lynvo open links in players?",
    answer:
      "You can open the Lynvo website in any browser to sign in and manage links. Lynvo supports opening links in players on Android TV, Android phones, and Android tablets. Lynvo opens links in Just (Video) Player, VLC for Android, MPV, or MX Player.",
  },
  {
    value: "links",
    question: "Which links can Lynvo save?",
    answer:
      "Lynvo can save Direct Media links, links supported by a Lynvo Plugin, and links handled by a configured Custom Plugin Server.",
  },
  {
    value: "privacy",
    question: "How does Lynvo protect account privacy?",
    answer:
      "Lynvo stores account records and link metadata, not the linked video files. Account controls can remove saved links, change the retention period, revoke sessions, and delete the account.",
  },
]
