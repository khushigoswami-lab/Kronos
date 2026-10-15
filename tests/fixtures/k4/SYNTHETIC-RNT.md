`synthetic-rnt.pptx` is wholly SYNTHETIC-QA-20261015. Its three invented
members are QA Synthetic 01, 02 and 03. It contains no copied member data,
images, presentation parts or real-member source-deck content.

`generate-synthetic-rnt.py` creates it using the installed python-pptx default
package and literal synthetic text, then normalizes ZIP metadata. The regression
test regenerates it and requires exact byte equality. Six MP4-labelled parts and
one poster-labelled part are deliberately inert text, with package relationships.
They prove byte/part preservation and provide no playback/native PowerPoint proof.

SHA-256: `e31499d74cc456407f0cff477a194bbdbcd0cf9d791f699ef89bfa37f6f07203`.

The REAL standalone 263-slide / 692-part / 6-MP4 evidence is retained separately
under artifacts/pathway-K; CI neither reads nor copies that private deck.
