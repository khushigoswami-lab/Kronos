"""Isolated python-pptx facts; member order only from explicit card manifests."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from proof_common import ProofError, atomic_json, cli_entry, local_path, read_json, redact, sha256


def read_facts(path, manifest=None):
    path = local_path(path)
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    presentation = Presentation(path)
    slides = []
    by_card = {}
    for index, slide in enumerate(presentation.slides, 1):
        records = []
        def visit(shapes, transform=(1, 1, 0, 0), parents=()):
            sx, sy, dx, dy = transform
            for shape in shapes:
                text = shape.text if shape.has_text_frame else ''
                local = [int(shape.left), int(shape.top), int(shape.width), int(shape.height)]
                absolute = [round(local[0] * sx + dx), round(local[1] * sy + dy), round(local[2] * sx), round(local[3] * sy)]
                lines = shape._element.xpath('./p:spPr/a:ln | ./p:grpSpPr/a:ln')
                kind = 'picture' if shape.shape_type == MSO_SHAPE_TYPE.PICTURE else ('no_photo' if text.strip().casefold() == 'no photo' else 'shape')
                record = {'id': shape.shape_id, 'parents': list(parents), 'name': redact(shape.name),
                          'text': redact(text), 'box_emu': local, 'absolute_box_emu': absolute,
                          'kind': kind, 'line_width_emu': int(lines[-1].get('w', '0')) if lines else None}
                if shape.has_table:
                    record['table'] = [[redact(cell.text) for cell in row.cells] for row in shape.table.rows]
                records.append(record)
                by_card[(index, shape.shape_id)] = (len(records), record)
                if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
                    xfrm = shape._element.grpSpPr.xfrm
                    cx, cy = int(xfrm.chExt.cx), int(xfrm.chExt.cy)
                    if not cx or not cy:
                        raise ProofError('Group transform has zero child extent')
                    child_sx, child_sy = sx * local[2] / cx, sy * local[3] / cy
                    visit(shape.shapes, (child_sx, child_sy,
                          absolute[0] - int(xfrm.chOff.x) * child_sx,
                          absolute[1] - int(xfrm.chOff.y) * child_sy), parents + (shape.shape_id,))
        visit(slide.shapes)
        slides.append({'number': index, 'slide_id': slide.slide_id,
                       'title': redact(slide.shapes.title.text) if slide.shapes.title is not None else '', 'shapes': records})
    sections = []
    for section in presentation._element.xpath('.//*[local-name()="section"]'):
        ids = [int(node.get('id')) for node in section if node.tag.endswith('}sldIdLst') for node in node]
        sections.append({'name': redact(section.get('name', '')), 'slide_ids': ids})
    card_sequence = {}
    for section, cards in (manifest or {}).items():
        ordered = []
        used = set()
        for card in cards:
            key = card['slide'], card['shape_id']
            if key not in by_card or key in used:
                raise ProofError('Card manifest references missing or duplicate shapes')
            used.add(key)
            ordinal, shape = by_card[key]
            ordered.append({'slide': key[0], 'shape_id': key[1], 'shape_order': ordinal,
                            'member_ref': redact(card['member_ref'])})
        card_sequence[redact(section)] = sorted(ordered, key=lambda row: (row['slide'], row['shape_order']))
    return {'deck_sha256': sha256(path), 'slide_size_emu': [int(presentation.slide_width), int(presentation.slide_height)],
            'slide_order': [row['slide_id'] for row in slides], 'slides': slides,
            'native_sections': sections, 'card_sequence': card_sequence,
            'card_identity_source': 'explicit manifest' if manifest else 'NOT PROVEN - no card manifest supplied',
            'native_rendering': 'NOT PROVEN - facts are package XML only'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pptx', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--card-manifest', type=Path)
    args = parser.parse_args()
    args.pptx, args.output = local_path(args.pptx), local_path(args.output)
    if args.card_manifest:
        args.card_manifest = local_path(args.card_manifest)
    if not sys.flags.isolated:
        raise ProofError('Run this tool with python -I')
    facts = read_facts(args.pptx, read_json(args.card_manifest) if args.card_manifest else None)
    if args.output.exists():
        raise ProofError('Facts output already exists')
    atomic_json(args.output, facts)
    print({'slides': len(facts['slides']), 'card_manifest': bool(args.card_manifest)})


if __name__ == '__main__':
    sys.exit(cli_entry(main))
