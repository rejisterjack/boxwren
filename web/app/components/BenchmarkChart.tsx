export default function BenchmarkChart() {
  return (
    <section className="benchmark-card">
      <span className="badge-kicker">Apple M5 · macOS 27.0.1 · October 29, 2026</span>
      <h2 className="section-title">What does one run cost?</h2>
      <p className="section-lead">
        These measurements cover different operations. The warm run reuses an engine. The other two start a
        process or a container.
      </p>
      <div className="benchmark-bars-container">
        {[
          ["Warm Rust engine", "1,057 ns", "Mean of 200 runs after 20 warmups"],
          ["Cold CLI", "6.1 ms", "Median including process startup"],
          ["Docker · Alpine 3.20", "185 ms", "Median of eight runs with the image cached"],
        ].map(([name, time, note]) => (
          <div key={name} className="benchmark-row">
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{name}</strong>
              <strong style={{ color: "var(--brand-emerald)" }}>{time}</strong>
            </div>
            <p className="row-note">{note}</p>
          </div>
        ))}
      </div>
      <div className="benchmark-reproduce-box">
        <h3>Reproduce from a checkout</h3>
        <pre className="reproduce-code" tabIndex={0}>
          <code>{`cargo run -p boxwren --release --example startup
cargo build -p boxwren-cli --release
time target/release/boxwren run tests/guests/clean.wat --report json
docker pull alpine:3.20
time docker run --rm alpine:3.20 true`}</code>
        </pre>
      </div>
    </section>
  );
}
