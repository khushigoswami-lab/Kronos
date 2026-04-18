# POC: external `.pptx` hyperlink feasibility

Generates five variants of a `main.pptx` that tries to hyperlink into a sibling
`presentations/demo.pptx` so the whole thing plays as one slideshow with
auto-return. The goal is to find out:

1. Can python-pptx emit a usable external hyperlink? (answered programmatically — **yes**)
2. Does PowerPoint actually launch the child in slideshow mode and return on exit? (**still needs a manual test**)
3. Which of the five variants behaves best?

## Layout

```
scripts/pptx-hyperlink-poc/
├── generate.py                    # build all variants + demo decks
├── verify.py                      # inspect rels XML programmatically
├── README.md                      # this file
└── output/                        # generated (git-ignored)
    ├── _shared/                   # demo.pptx + demo2.pptx (link targets)
    ├── variant-1-dotslash/        # high-level API, Target="./presentations/demo.pptx"
    │   ├── main.pptx
    │   ├── variant-1-dotslash.zip # ship this to the test machine
    │   └── _unzipped/             # what the zip unpacks to
    ├── variant-2-nodotslash/      # high-level API, Target="presentations/demo.pptx"
    ├── variant-3-rawopc-noaction/ # raw OPC rel, no `action` attribute
    ├── variant-4-rawopc-hlinkpres/# raw OPC rel, action="ppaction://hlinkpres"
    └── variant-5-two-buttons/     # two buttons -> two child decks, hlinkpres
```

## Generation + static checks (already done)

```
python scripts/pptx-hyperlink-poc/generate.py   # bundles under output/
python scripts/pptx-hyperlink-poc/verify.py     # pass/fail per variant
```

Both scripts must run inside the `gogreen-ppt-service-1` container on Windows
dev boxes (host Python 3.14 has an lxml import bug). Typical invocation:

```
docker cp scripts/pptx-hyperlink-poc gogreen-ppt-service-1:/tmp/poc
docker exec gogreen-ppt-service-1 sh -c 'rm -rf /tmp/poc/__pycache__; python /tmp/poc/generate.py'
docker exec gogreen-ppt-service-1 sh -c 'python /tmp/poc/verify.py'
docker cp gogreen-ppt-service-1:/tmp/poc/output scripts/pptx-hyperlink-poc/output
```

`verify.py` confirmed all five variants produce correct OOXML:
- `TargetMode="External"` on every hyperlink rel
- Relative path preserved on save (both `./prefix` and bare forms)
- `<a:hlinkClick>` present on the shape with correct `r:id`
- Variants 4 & 5 carry `action="ppaction://hlinkpres"` (the value PowerPoint
  writes when the user picks *Insert → Action → Hyperlink to → Other PowerPoint
  Presentation*)

## Manual test (the one that only PowerPoint can answer)

1. Copy `output/variant-*/variant-*.zip` to a **Windows 10/11 + Microsoft 365 /
   Office desktop** machine. Do this for all five variants.
2. Extract each zip to its own folder (the folder will contain `main.pptx` and
   `presentations/demo.pptx`, plus `demo2.pptx` for variant 5).
3. For each variant, open `main.pptx`, press **F5** to start slideshow from the
   first slide, and record the behavior below.
4. Try each variant with default Protected View settings (do NOT pre-trust the
   folder) — we want to know what the user sees the first time.

### What to record per variant

| Check | Why it matters |
|---|---|
| **1. Click the button** — does the child deck open? | Baseline — does the hyperlink fire at all? |
| **2. Does the child open in slideshow mode or edit mode?** | Slideshow = good. Edit = breaks the meeting flow. |
| **3. Arrow through the child deck, hit the end** — does control return to `main.pptx` slideshow automatically, or do you drop back to edit mode / taskbar? | The "auto-return" is the whole point. |
| **4. Does `main.pptx` resume at slide 2 (the "After return" slide)?** | Confirms the session survives. |
| **5. Is there a security prompt on first click? Is it blocking or one-click-dismissable?** | Determines whether chapters need Trust Center training. |
| **6. Does Tab+Enter work on the button (keyboard-only)?** | MCs presenting without a mouse. |
| **7. Move the unzipped folder to a different path (Desktop, Dropbox-synced, path with spaces). Does the link still resolve?** | Validates the relative-path claim. |
| **8. For variant 5 only**: does each button launch its own child deck, and does each return correctly? | Confirms multi-member slides work. |

### Suggested recording format

Paste results back to Claude in a table like:

```
Variant 1 (dotslash):       opens=slideshow  returns=yes  prompt=one-click  kbd=yes  move=ok
Variant 2 (nodotslash):     opens=slideshow  returns=yes  prompt=one-click  kbd=yes  move=ok
Variant 3 (rawopc-noact):   opens=edit-mode  returns=-    prompt=-          kbd=-    move=-
Variant 4 (rawopc-hlinkpres): opens=slideshow returns=yes prompt=one-click kbd=yes  move=ok
Variant 5 (two-buttons):    both-slideshow   both-return  prompt=one-click  kbd=yes  move=ok
```

## Decision criteria

- **Any one of variants 1/2/4/5 passes all 8 checks → implementation plan goes ahead** using whichever variant passed. Preference: variant 4 or 5 since they match what PowerPoint writes natively (`ppaction://hlinkpres`).
- **Only variants 1/2 pass, variants 3/4 fail** → use the high-level API (simpler).
- **Only variants 3/4 pass, variants 1/2 fail** → python-pptx's `click_action.hyperlink.address` isn't enough on its own; we need the raw OPC path.
- **All variants open child in edit mode or don't auto-return** → the whole design is dead, fall back to rendering member decks as images (Option 2 in the plan doc).

## Cleanup

Everything in `output/` is regenerated on each run. Safe to delete.
When the POC is done and a decision is made, the whole `scripts/pptx-hyperlink-poc/` folder can be deleted — it has no runtime dependencies.
