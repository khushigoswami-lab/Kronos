// Literal expected visibility, shared across static parser, native browser and route probes.
// The first direct summary is visible even when it is not the first element child.
export const nativeDetailsCases = [
  { name: "closed content", visible: false, wrap: (s: string) => `<details><summary>Collapsed</summary>${s}</details>` },
  { name: "closed without summary", visible: false, wrap: (s: string) => `<details>${s}</details>` },
  { name: "second summary", visible: false, wrap: (s: string) => `<details><summary>First</summary><summary>${s}</summary></details>` },
  { name: "second summary after hidden first", visible: false, wrap: (s: string) => `<details><summary hidden>First</summary><summary>${s}</summary></details>` },
  { name: "named group later open", visible: false, wrap: (s: string) => `<details name="group" open><summary>First open</summary></details><details name="group" open><summary>Later open</summary>${s}</details>` },
  { name: "nondirect summary", visible: false, wrap: (s: string) => `<details><div><summary>${s}</summary></div></details>` },
  { name: "open inner under closed outer", visible: false, wrap: (s: string) => `<details><summary>Outer</summary><details open>${s}</details></details>` },
  { name: "closed inner under open outer", visible: false, wrap: (s: string) => `<details open><details><summary>Inner</summary>${s}</details></details>` },
  { name: "inner summary under hidden outer content", visible: false, wrap: (s: string) => `<details><summary>Outer</summary><details><summary>${s}</summary></details></details>` },
  { name: "inner closed in visible outer summary", visible: false, wrap: (s: string) => `<details><summary><details><summary>Inner</summary>${s}</details></summary></details>` },
  { name: "open", visible: true, wrap: (s: string) => `<details open><summary>Expanded</summary>${s}</details>` },
  { name: "named group first open", visible: true, wrap: (s: string) => `<details name="group" open>${s}</details><details name="group" open><summary>Later open</summary></details>` },
  { name: "boolean open false", visible: true, wrap: (s: string) => `<details open="false">${s}</details>` },
  { name: "first summary", visible: true, wrap: (s: string) => `<details><summary>${s}</summary><div>Hidden unrelated text</div></details>` },
  { name: "first summary after ordinary child", visible: true, wrap: (s: string) => `<details><div>Hidden earlier child</div><summary><div>${s}</div></summary></details>` },
  { name: "nested first summaries", visible: true, wrap: (s: string) => `<details><summary><details><summary>${s}</summary></details></summary></details>` },
  { name: "open inner in first summary", visible: true, wrap: (s: string) => `<details><summary><details open>${s}</details></summary></details>` },
  { name: "closed first summary under open outer", visible: true, wrap: (s: string) => `<details open><details><summary>${s}</summary></details></details>` },
] as const;

export const nativeDetailsReport = '<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>Fixture Chapter</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>1</td></tr><tr><td></td><td></td><td></td><td>Fake Recipient</td><td>Fake Region</td><td>Fake Chapter</td><td>01/10/2026</td></tr></table>';

export const hiddenNativeFields = [
  { name: "sponsor name", source: nativeDetailsReport.replace('Fake Sponsor', '<details><summary>Fake</summary> Sponsor</details>') },
  { name: "recipient name", source: nativeDetailsReport.replace('Fake Recipient', '<details><summary>Fake</summary><span> Recipient</span></details>') },
  { name: "application date", source: nativeDetailsReport.replace('01/10/2026', '<details><summary></summary>01/10/2026</details>') },
  { name: "parameter text", source: nativeDetailsReport.replace('01/01/2000', '<details><summary></summary>01/01/2000</details>') },
] as const;
