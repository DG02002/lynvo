import { Link } from "~/components/app-link"
import { PolicyLayout, PolicySection } from "~/components/policy-layout"
import { SupportChannelLinks } from "~/components/support-channel-links"
import { policyPaths } from "~/lib/paths"

const cookieRows = [
  {
    source: "Lynvo",
    name: "__Host-session",
    duration: "Up to 1 year; cleared when you sign out",
    purpose: "Authentication and session continuity",
    domain: "Lynvo host",
  },
  {
    source: "Lynvo",
    name: "lynvo_signed_in",
    duration: "Up to 1 year; cleared when you sign out",
    purpose:
      "Remembering that you are signed in, so pages open in the right state",
    domain: "Lynvo host",
  },
  {
    source: "Lynvo",
    name: "lynvo_oauth_state",
    duration: "Up to 10 minutes; cleared after the Google sign-in callback",
    purpose: "Protecting the Google sign-in request",
    domain: "Lynvo host",
  },
] as const

const browserStorageRows = [
  {
    source: "Lynvo",
    name: "lynvo-theme",
    duration: "Until cleared",
    purpose: "Remembering light or dark appearance",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-session:v1",
    duration: "Until you sign out or clear it",
    purpose: "Showing your account details before the server answers",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-library and lynvo-library-saved",
    duration: "Until you sign out or clear it",
    purpose: "Showing your saved links before the server answers",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:player-preferences:v1",
    duration: "Until you sign out or clear it",
    purpose: "Remembering the selected players",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:settings",
    duration: "Until you sign out or clear it",
    purpose: "Remembering display and saving preferences",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:remote-play-target:v1",
    duration: "Until you sign out or clear it",
    purpose: "Remembering the selected Remote Play device",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:plugin-domain-suggestion-dismissals",
    duration: "Until you sign out or clear it",
    purpose: "Remembering which Plugin suggestions you dismissed",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:reduced-visual-effects",
    duration: "Until cleared",
    purpose: "Remembering your visual effects preference on this device",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-first-screen:v1",
    duration: "Until replaced or signed out",
    purpose: "Showing a preview of your Library while it loads",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-last-place:v1",
    duration: "Up to twelve hours, or until you sign out",
    purpose: "Returning to the same Saved link or item after playback",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:pending-share",
    duration: "Up to seven days",
    purpose: "Keeping a shared link until you save or clear it",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-data",
    duration: "Until you sign out or close the tab",
    purpose: "Showing your settings pages without waiting for the server",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo:chunk-reload",
    duration: "Until you close the tab",
    purpose: "Preventing repeated reloads after an update",
    domain: "Lynvo origin",
  },
  {
    source: "Lynvo",
    name: "lynvo-shell",
    duration: "Until the next update",
    purpose: "Opening Lynvo faster and showing a page when you are offline",
    domain: "Lynvo origin",
  },
] as const

export const CookiePolicyContent = () => (
  <PolicyLayout title="Cookie policy" updatedAt="December 26, 2026">
    <p className="max-w-3xl text-left text-base leading-7 text-foreground">
      This Cookie Policy explains what cookies and similar technologies Lynvo
      uses, why Lynvo uses them, and how you can manage them. Read it with the{" "}
      <Link
        to={policyPaths.privacyPolicy}
        className="underline underline-offset-4"
      >
        Privacy policy
      </Link>
      , which explains how Lynvo processes personal data more broadly.
    </p>

    <PolicySection title="What cookies and similar technologies are">
      <p>
        Cookies are small text files placed on your device when you use an
        online service. They can remember details such as whether you are signed
        in, protect requests from misuse, or retain an appearance preference.
      </p>
      <p>
        In this policy, “cookies” also means similar browser technologies,
        including local storage and identifiers used by service providers.
        First-party cookies are set by Lynvo. A service provider may set
        third-party cookies or identifiers to help deliver or secure Lynvo.
      </p>
      <p>
        Google sign-in redirects your browser to Google to complete
        authentication. Lynvo does not embed a Google sign-in widget or set
        Google cookies on the Lynvo origin. Google may use cookies on its own
        domains during sign-in under Google&apos;s policies.
      </p>
    </PolicySection>

    <PolicySection title="Necessary cookies used by Lynvo">
      <p>
        Necessary cookies are required to operate Lynvo. They support sign-in,
        session continuity, request security, fraud and abuse prevention, and
        user-selected functionality. Lynvo does not provide a separate
        preference control for these cookies because disabling them would stop
        parts of Lynvo from working.
      </p>

      <div className="my-6 overflow-x-auto">
        <table className="w-full min-w-2xl border-collapse border border-foreground/20 text-left text-sm [&_td+td]:border-l [&_td+td]:border-foreground/20 [&_th+th]:border-l [&_th+th]:border-foreground/20">
          <thead>
            <tr>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Cookie name</th>
              <th className="px-4 py-3 font-semibold">Duration</th>
              <th className="px-4 py-3 font-semibold">Purpose</th>
              <th className="px-4 py-3 font-semibold">Domain</th>
            </tr>
          </thead>
          <tbody>
            {cookieRows.map((cookie) => (
              <tr
                key={cookie.name}
                className="border-t border-foreground/20 align-top"
              >
                <td className="px-4 py-3">{cookie.source}</td>
                <td className="px-4 py-3 font-mono text-xs">{cookie.name}</td>
                <td className="px-4 py-3">{cookie.duration}</td>
                <td className="px-4 py-3">{cookie.purpose}</td>
                <td className="px-4 py-3">{cookie.domain}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p>
        Cloudflare may also use cookies or device signals when providing site
        delivery, request security, and rate limiting for Lynvo. Cloudflare
        controls the exact cookie names and durations, which can vary with the
        security features in use, your browser, and your region.
      </p>
    </PolicySection>

    <PolicySection title="Similar browser storage used by Lynvo">
      <p>
        Lynvo uses local browser storage for settings that do not need to be
        sent with every web request, and to show pages faster. The table lists
        the current items:
      </p>

      <div className="my-6 overflow-x-auto">
        <table className="w-full min-w-xl border-collapse border border-foreground/20 text-left text-sm [&_td+td]:border-l [&_td+td]:border-foreground/20 [&_th+th]:border-l [&_th+th]:border-foreground/20">
          <thead>
            <tr>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Storage item</th>
              <th className="px-4 py-3 font-semibold">Duration</th>
              <th className="px-4 py-3 font-semibold">Purpose</th>
              <th className="px-4 py-3 font-semibold">Domain</th>
            </tr>
          </thead>
          <tbody>
            {browserStorageRows.map((storageItem) => (
              <tr
                key={storageItem.name}
                className="border-t border-foreground/20 align-top"
              >
                <td className="px-4 py-3">{storageItem.source}</td>
                <td className="px-4 py-3 font-mono text-xs">
                  {storageItem.name}
                </td>
                <td className="px-4 py-3">{storageItem.duration}</td>
                <td className="px-4 py-3">{storageItem.purpose}</td>
                <td className="px-4 py-3">{storageItem.domain}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PolicySection>

    <PolicySection title="Analytics and marketing cookies">
      <p>
        Lynvo does not use optional analytics or marketing cookies, including
        advertising cookies, in the current service. If Lynvo adds them, this
        policy will identify their source, name, duration, purpose, domain, and
        available choices.
      </p>
    </PolicySection>

    <PolicySection title="Managing cookies and browser storage">
      <p>
        Lynvo currently uses only the cookies and browser storage required for
        authentication, security, appearance, player defaults, saved-link
        caching, and connected devices.
      </p>
      <p>
        Your browser settings can block or delete cookies and local storage.
        Blocking necessary storage may prevent sign-in, security checks,
        appearance settings, or other features from working correctly.
      </p>
      <p>
        Cookie and browser-storage choices apply to the browser and device where
        you make them. You may need to repeat the choice on another browser or
        device.
      </p>
      <p>
        Cookies that Google sets on Google domains are controlled by Google and
        are not listed as Lynvo cookies. Review Google&apos;s privacy controls
        for those cookies.
      </p>
    </PolicySection>

    <PolicySection title="Changes to this policy">
      <p>
        Lynvo may update this policy when its storage practices, providers, or
        legal obligations change. The updated date at the top shows when the
        policy was most recently revised. Lynvo will present material changes as
        required by applicable law.
      </p>
    </PolicySection>

    <PolicySection title="Additional information and questions">
      <p>
        For questions about this cookie policy or Lynvo&apos;s use of browser
        storage, use <SupportChannelLinks />.
      </p>
    </PolicySection>
  </PolicyLayout>
)
