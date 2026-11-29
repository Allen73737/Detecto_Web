export function Privacy() {
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <h2 className="pt-2 text-lg font-semibold">What is stored, and for how long</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>
          <strong>Uploaded files</strong> are stored temporarily under random names and deleted as
          soon as analysis finishes (a sweep removes any leftovers within 15 minutes).
        </li>
        <li>
          <strong>Scan reports</strong> are kept for 24 hours and then deleted automatically. They
          contain extracted text with personal details masked: email usernames, phone numbers, card,
          bank account, Aadhaar and PAN numbers.
        </li>
        <li>
          <strong>Investigation cases</strong> you create keep a copy of attached reports for 30
          days.
        </li>
        <li>
          <strong>Feedback and scam reports</strong> you send are kept for review (90 and 60 days).
          They are never used for training without human review.
        </li>
        <li>
          <strong>Your history</strong> lives only in this browser (localStorage). You can delete it
          at any time.
        </li>
        <li>
          <strong>Server logs</strong> contain the request method, path, status, timing and a random
          request ID — never what you submitted.
        </li>
        <li>
          No accounts are needed, and there are no analytics, advertising trackers or third-party
          cookies.
        </li>
      </ul>
      <h2 className="pt-2 text-lg font-semibold">What may be sent to other services</h2>
      <p className="text-muted-foreground">
        Every external contact for your scan is listed in the report under “Data sent to external
        services”. Depending on configuration:
      </p>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>
          <strong>The website you submitted</strong> is fetched once (no cookies, no JavaScript) to
          check redirects and login forms.
        </li>
        <li>
          <strong>Domain names</strong> are looked up in DNS and in public registration data
          (rdap.org).
        </li>
        <li>
          <strong>Threat feeds</strong> (OpenPhish, URLhaus) are downloaded in bulk and matched on
          our server, so your links are not sent to them.
        </li>
        <li>
          Optional sources, used only if the operator adds an API key: Google Safe Browsing,
          VirusTotal, AbuseIPDB and Spamhaus.
        </li>
        <li>
          An optional AI writing helper may receive the <em>redacted findings</em> (never your raw
          submission). It is off by default.
        </li>
      </ul>
      <h2 className="pt-2 text-lg font-semibold">Your submissions are not executed</h2>
      <p className="text-muted-foreground">
        Files are parsed in an isolated process with size, time and memory limits. Macros, scripts
        and programs are flagged, never run.
      </p>
    </article>
  );
}
