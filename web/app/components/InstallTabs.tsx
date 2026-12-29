"use client";

import examples from "../../lib/examples.json";
import { useState } from "react";

type TabId = "python" | "rust" | "cli" | "go";

export default function InstallTabs() {
  const [activeTab, setActiveTab] = useState<TabId>("python");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const tabs: Record<
    TabId,
    {
      label: string;
      cmd: string;
      badge: string;
      fileTitle: string;
      example: string;
      docsUrl: string;
      docsLabel: string;
    }
  > = {
    python: {
      label: "Python (pip)",
      cmd: "pip install boxwren-py",
      badge: "PyPI Wheels (3.12 & 3.13)",
      fileTitle: "agent_sandbox.py",
      example: examples.python,
      docsUrl: "https://pypi.org/project/boxwren-py/",
      docsLabel: "PyPI Package Details ↗",
    },
    rust: {
      label: "Rust (Cargo)",
      cmd: "cargo add --path /path/to/boxwren/crates/boxwren",
      badge: "Source checkout",
      fileTitle: "main.rs",
      example: examples.rust,
      docsUrl: "https://docs.rs/boxwren",
      docsLabel: "docs.rs API Reference ↗",
    },
    cli: {
      label: "CLI (Binary)",
      cmd: "cargo install --path crates/boxwren-cli --locked",
      badge: "From a source checkout",
      fileTitle: "terminal",
      example: examples.cli,
      docsUrl: "https://github.com/rejisterjack/boxwren/releases",
      docsLabel: "GitHub Release Binaries ↗",
    },
    go: {
      label: "Go (C ABI)",
      cmd: "cargo build --release -p boxwren-ffi && cd bindings/go && go test ./...",
      badge: "Checkout · save main.go in bindings/go/cmd/example",
      fileTitle: "main.go",
      example: examples.go,
      docsUrl: "https://github.com/rejisterjack/boxwren/tree/main/bindings/go",
      docsLabel: "Go bindings ↗",
    },
  };

  const current = tabs[activeTab];

  const [copyError, setCopyError] = useState(false);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyError(false);
      return true;
    } catch {
      setCopyError(true);
      return false;
    }
  }
  const handleCopyCmd = async () => {
    if (!(await copy(current.cmd))) return;
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const handleCopyCode = async () => {
    if (!(await copy(current.example))) return;
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div className="install-tabs-card" aria-label="Rapid Polyglot Onboarding Installation">
      {copyError && <p role="alert">Clipboard unavailable. Select the text to copy it manually.</p>}
      {/* Ecosystem Tabs */}
      <div className="install-tab-nav" role="tablist" aria-label="Ecosystem Choices">
        {(Object.keys(tabs) as TabId[]).map((key) => {
          const tab = tabs[key];
          const isSelected = activeTab === key;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={isSelected}
              className={`install-tab-btn ${isSelected ? "active" : ""}`}
              onClick={() => setActiveTab(key)}
            >
              <span className="tab-label">{tab.label}</span>
              <span className="tab-badge">{tab.badge}</span>
            </button>
          );
        })}
      </div>

      {/* Terminal Command Bar */}
      <div className="install-cmd-bar">
        <span className="terminal-prompt-char" aria-hidden="true">
          $
        </span>
        <code className="install-cmd-text">{current.cmd}</code>
        <button
          type="button"
          className="copy-btn"
          onClick={handleCopyCmd}
          aria-label="Copy installation command"
        >
          {copiedCmd ? "Copied!" : "Copy"}
        </button>
      </div>

      {/* Code Snippet Enclave */}
      <div className="install-code-enclave">
        <div className="code-enclave-header">
          <span className="enclave-filename">{current.fileTitle}</span>
          <div className="enclave-actions">
            <a href={current.docsUrl} target="_blank" rel="noreferrer" className="enclave-docs-link">
              {current.docsLabel}
            </a>
            <button
              type="button"
              className="copy-btn copy-btn-sm"
              onClick={handleCopyCode}
              aria-label="Copy code example"
            >
              {copiedCode ? "Copied Snippet!" : "Copy Code"}
            </button>
          </div>
        </div>
        <pre className="install-code-block" tabIndex={0} aria-label={`${current.label} integration code`}>
          <code>{current.example}</code>
        </pre>
      </div>
    </div>
  );
}
