export function MobileNotice() {
  return (
    <main className="phone-gate">
      <div className="phone-gate-glow" aria-hidden="true" />
      <section className="phone-gate-card" aria-label="Desktop experience notice">
        <div className="phone-gate-monogram" aria-hidden="true">
          V
        </div>
        <small className="phone-gate-eyebrow">DESKTOP EDITION</small>
        <h1 className="phone-gate-title">Crafted for a Larger Screen</h1>
        <p className="phone-gate-body">
          This experience isn&rsquo;t ready for phones yet. Every frame, scroll pause, and quiet
          interaction was built for a desktop viewport.
        </p>
        <p className="phone-gate-body subtle">
          Please visit on a PC or laptop to explore the full site.
        </p>
        <div className="phone-gate-rule" aria-hidden="true" />
        <div className="phone-gate-signoff">VISURUTHIKKUMARARAYAN</div>
      </section>
    </main>
  )
}
