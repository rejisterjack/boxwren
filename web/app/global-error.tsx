"use client";
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#060907", color: "#f3f4f6", fontFamily: "system-ui", padding: "10vw" }}>
        <main>
          <strong>Boxwren</strong>
          <h1>Could not load this page</h1>
          <p>Try again or return to the homepage.</p>
          <button onClick={reset}>Try again</button>{" "}
          <button onClick={() => location.assign("/")}>Home</button>
        </main>
      </body>
    </html>
  );
}
