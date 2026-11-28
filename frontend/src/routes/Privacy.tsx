export function Privacy() {
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <h2 className="pt-2 text-lg font-semibold">What this build stores (Phase 0)</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>Nothing you submit — there is no submission feature yet.</li>
        <li>
          Server logs contain only the request method, path, status code, timing, and a random
          request ID. They never contain submitted content.
        </li>
        <li>No accounts, no cookies, no analytics, no third-party trackers.</li>
        <li>No data is sent to any third-party service.</li>
      </ul>
      <h2 className="pt-2 text-lg font-semibold">Planned policy for analysis (Phase 1)</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>Uploaded files are deleted right after processing.</li>
        <li>Reports expire automatically (default 24 hours).</li>
        <li>Personal data is redacted before storage and before any external lookup.</li>
        <li>Every external lookup is listed in your report.</li>
        <li>Your submissions are never used for training without your consent.</li>
      </ul>
    </article>
  );
}
