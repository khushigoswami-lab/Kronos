"""Native PowerPoint PNG export, protected by the one central render lock."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from proof_common import LOCKS, ProofError, atomic_json, cli_entry, exclusive_lock, local_path, sha256


def select_slides(path, indices, title):
    path = local_path(path)
    from pptx import Presentation
    presentation = Presentation(path)
    count = len(presentation.slides)
    if title:
        def matches(slide):
            # Template decks often use ordinary textboxes, without placeholders.
            def texts(shapes):
                for shape in shapes:
                    if shape.has_text_frame:
                        yield shape.text
                    if hasattr(shape, 'shapes'):
                        yield from texts(shape.shapes)
            return any(title.casefold() in text.casefold() for text in texts(slide.shapes))
        indices = [i for i, slide in enumerate(presentation.slides, 1)
                   if matches(slide)]
    if not indices or len(set(indices)) != len(indices) or any(i < 1 or i > count for i in indices):
        raise ProofError('Slide selection empty, duplicate, or outside the presentation')
    return indices


def render(path, output, indices, lock_path=LOCKS / 'powerpoint-render.lock', dispatch=None):
    path, output = local_path(path), local_path(output)
    lock_path = local_path(lock_path)
    path = local_path(path.resolve())
    if not path.is_file() or output.exists() or not indices or any(i < 1 for i in indices):
        raise ProofError('Existing deck, positive slide indices and fresh output required')
    if dispatch is None:
        from win32com.client import DispatchEx
        dispatch = DispatchEx
    with exclusive_lock(lock_path):
        if Path(lock_path).with_suffix('.blocked.json').exists():
            raise ProofError('Previous COM cleanup failed; controller inspection required')
        app = presentation = None
        failed = False
        cleanup_failed = False
        try:
            app = dispatch('PowerPoint.Application')
            presentation = app.Presentations.Open(str(path), ReadOnly=True, WithWindow=False)
            if any(i > presentation.Slides.Count for i in indices) or len(set(indices)) != len(indices):
                raise ProofError('Slide selection invalid')
            output.mkdir(parents=True, exist_ok=False)
            for index in indices:
                presentation.Slides(index).Export(str((output / f'slide-{index:03d}.png').resolve()), 'PNG', 1600, 900)
        except Exception:
            failed = True
        finally:
            if presentation is not None:
                try:
                    presentation.Close()
                except Exception:
                    cleanup_failed = True
            if app is not None:
                try:
                    app.Quit()
                except Exception:
                    cleanup_failed = True
        if cleanup_failed:
            # Keep a blocker separate from the mutex; all future drivers refuse it.
            atomic_json(Path(lock_path).with_suffix('.blocked.json'), {'reason': 'COM cleanup failed; controller must inspect process', 'evidence_valid': False})
        if failed or cleanup_failed:
            if output.exists():
                atomic_json(output / 'INVALID.json', {'evidence_valid': False, 'reason': 'native rendering or cleanup failed'})
            raise ProofError('Native PowerPoint export or cleanup failed; partial PNGs are not evidence')
        receipt = {'native_powerpoint': True, 'evidence_valid': True, 'size': [1600, 900],
                   'deck_sha256': sha256(path), 'slides': indices,
                   'png_sha256': {f'slide-{i:03d}.png': sha256(output / f'slide-{i:03d}.png') for i in indices}}
        atomic_json(output / 'render-receipt.json', receipt)
        return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pptx', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument('--slides', help='Comma-separated 1-based slide numbers')
    selection.add_argument('--title', help='Case-insensitive text search, including template title textboxes and groups; inspect selected numbers')
    args = parser.parse_args()
    args.pptx, args.output = local_path(args.pptx), local_path(args.output)
    if (LOCKS / 'powerpoint-render.blocked.json').exists():
        raise ProofError('Previous PowerPoint cleanup failed; controller inspection required')
    try:
        indices = [int(value) for value in args.slides.split(',')] if args.slides else []
    except ValueError:
        raise ProofError('Slide numbers must be integers') from None
    indices = select_slides(args.pptx, indices, args.title)
    receipt = render(args.pptx, args.output, indices)
    print({'slides': receipt['slides'], 'native_powerpoint': True})


if __name__ == '__main__':
    sys.exit(cli_entry(main))
