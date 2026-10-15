"""Create a tiny SYNTHETIC package, never derived from a member presentation.

Six MP4-labelled parts contain inert text (not playable video). They exercise
package/media preservation only; native playback and REAL deck proof are separate.
Run with installed python-pptx/lxml; no service, clock, randomness or downloads.
"""
from datetime import datetime
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from lxml import etree
from pptx import Presentation
from pptx.util import Inches, Pt

LABEL = "SYNTHETIC-QA-20261015"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"


def generate():
    deck = Presentation()
    deck.core_properties.title = LABEL
    deck.core_properties.author = "Synthetic CI fixture generator"
    deck.core_properties.last_modified_by = "Synthetic CI fixture generator"
    deck.core_properties.created = datetime(2026, 10, 15)
    deck.core_properties.modified = datetime(2026, 10, 15)
    for index in range(1, 4):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        name = slide.shapes.add_textbox(Inches(1), Inches(0.5), Inches(7), Inches(0.5))
        name.text_frame.paragraphs[0].text = f"QA Synthetic {index:02}"
        name.text_frame.paragraphs[0].font.bold = True
        name.text_frame.paragraphs[0].runs[0].font.bold = True
        name.text_frame.paragraphs[0].font.size = Pt(28)
        for col, (value, label) in enumerate([(index, "1-2-1s"), (index + 1, "Referrals"), (index + 2, "CEUs")]):
            box = slide.shapes.add_textbox(Inches(1 + col * 3), Inches(2), Inches(2), Inches(1))
            box.text_frame.paragraphs[0].text = str(value)
            box.text_frame.paragraphs[0].font.size = Pt(24)
            box.text_frame.add_paragraph().text = label
        footer = slide.shapes.add_textbox(Inches(1), Inches(5), Inches(8), Inches(1))
        footer.text_frame.text = f"{LABEL} / tenure 2020 / timer preserved / fake member {index:02}"
    stream = BytesIO()
    deck.save(stream)
    with ZipFile(stream) as archive:
        parts = {name: archive.read(name) for name in archive.namelist()}
    types = etree.fromstring(parts['[Content_Types].xml'])
    types.append(etree.Element(f'{{{CT}}}Default', Extension='mp4', ContentType='video/mp4'))
    types.append(etree.Element(f'{{{CT}}}Default', Extension='bin', ContentType='application/octet-stream'))
    parts['[Content_Types].xml'] = etree.tostring(types)
    rel_path = 'ppt/slides/_rels/slide1.xml.rels'
    rels = etree.fromstring(parts[rel_path])
    for index in range(1, 7):
        filename = f'synthetic-timer-{index}.mp4'
        parts[f'ppt/media/{filename}'] = f'{LABEL} INERT FAKE MP4 {index}; no playable content'.encode()
        rels.append(etree.Element(f'{{{REL}}}Relationship', Id=f'rIdSynthetic{index}',
            Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/video',
            Target=f'../media/{filename}'))
    parts['ppt/media/synthetic-poster.bin'] = f'{LABEL} INERT FAKE POSTER'.encode()
    rels.append(etree.Element(f'{{{REL}}}Relationship', Id='rIdSyntheticPoster',
        Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
        Target='../media/synthetic-poster.bin'))
    parts[rel_path] = etree.tostring(rels)
    output = BytesIO()
    with ZipFile(output, 'w') as archive:
        for name, raw in parts.items():
            info = ZipInfo(name, date_time=(2026, 10, 15, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, raw)
    return output.getvalue()


if __name__ == '__main__':
    destination = Path(__file__).with_name('synthetic-rnt.pptx')
    with destination.open('xb') as stream:
        stream.write(generate())
