"""
BNI Kronos PPT Maker — Standalone Flask App
Run on a separate port from the main radio_inline app.
"""

import os
import uuid
import json
import tempfile
import logging

from flask import Flask, request, render_template, jsonify, send_file
from slide_templates import build_full_presentation, TEMPLATE_MAP
from meeting_config import MEETING_SLIDES

logging.basicConfig(
    filename=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bni_ppt.log'),
    level=logging.DEBUG,
    format='%(asctime)s %(levelname)s: %(message)s',
)
log = logging.getLogger(__name__)

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 100 * 1024 * 1024  # 100MB

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOWNLOADS_DIR = os.path.join(BASE_DIR, 'static', 'downloads')
UPLOADS_DIR = os.path.join(BASE_DIR, 'static', 'uploads')
DATA_DIR = os.path.join(BASE_DIR, 'data')
os.makedirs(DOWNLOADS_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)

MEETING_DATA_FILE = os.path.join(DATA_DIR, 'meeting_data.json')


@app.route('/')
def index():
    return render_template('index.html', templates=list(TEMPLATE_MAP.keys()))


@app.route('/generate', methods=['POST'])
def generate():
    """Generate PPT from JSON slide configs."""
    try:
        payload = request.get_json()
        if not payload or 'slides' not in payload:
            return jsonify({'error': 'No slides data provided'}), 400

        slides_config = payload['slides']
        if not slides_config:
            return jsonify({'error': 'At least one slide is required'}), 400

        log.info(f"Generating BNI PPT with {len(slides_config)} slides")

        unique_id = uuid.uuid4().hex[:8]
        filename = f'BNI_Kronos_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        build_full_presentation(slides_config, output_path)

        log.info(f"PPT generated: {filename}")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
        })

    except Exception as e:
        log.error(f"Generation failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/upload', methods=['POST'])
def upload():
    """Upload a photo/video asset."""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file'}), 400

        file = request.files['file']
        ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
        allowed = ('png', 'jpg', 'jpeg', 'gif', 'mp4', 'avi', 'mov', 'webm')
        if ext not in allowed:
            return jsonify({'error': f'Unsupported: {ext}'}), 400

        unique_name = f"{uuid.uuid4().hex[:8]}_{file.filename}"
        save_path = os.path.join(UPLOADS_DIR, unique_name)
        file.save(save_path)

        return jsonify({
            'filename': unique_name,
            'path': save_path,
            'url': f'/static/uploads/{unique_name}',
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/templates')
def get_templates():
    """Return available template names."""
    return jsonify({'templates': list(TEMPLATE_MAP.keys())})


# ── Meeting Builder Routes ───────────────────────────────────────

@app.route('/quick-add')
def quick_add():
    """Quick Add page — pick name, pick slide, add cards."""
    return render_template('quick_add.html')


@app.route('/quick-add/names')
def quick_add_names():
    """Extract all unique names from existing meeting data."""
    names = set()
    if os.path.exists(MEETING_DATA_FILE):
        with open(MEETING_DATA_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        for slide_id, slide_data in data.get('slides', {}).items():
            # Direct name fields
            for key in ('name', 'sponsor_name', 'next_presenter'):
                val = slide_data.get(key, '')
                if val and isinstance(val, str) and val.strip():
                    names.add(val.strip())
            # Names inside _cards
            for card in slide_data.get('_cards', []):
                if isinstance(card, dict):
                    for key in ('name', 'sponsor_name', 'next_presenter'):
                        val = card.get(key, '')
                        if val and isinstance(val, str) and val.strip():
                            names.add(val.strip())
            # Names inside person lists (people, visitors)
            for key in ('people', 'visitors'):
                items = slide_data.get(key, [])
                if isinstance(items, list):
                    for item in items:
                        if isinstance(item, dict):
                            for nk in ('name', 'visitor_name'):
                                val = item.get(nk, '')
                                if val and isinstance(val, str) and val.strip():
                                    names.add(val.strip())
    sorted_names = sorted(names, key=str.lower)
    return jsonify({'names': sorted_names})


@app.route('/meeting-config')
def meeting_config():
    """Return the full 52-slide meeting config."""
    return jsonify({'slides': MEETING_SLIDES})


@app.route('/meeting-data', methods=['GET'])
def get_meeting_data():
    """Load saved meeting data."""
    if os.path.exists(MEETING_DATA_FILE):
        with open(MEETING_DATA_FILE, 'r', encoding='utf-8') as f:
            return jsonify(json.load(f))
    return jsonify({'slides': {}})


@app.route('/meeting-data', methods=['POST'])
def save_meeting_data():
    """Save meeting data to JSON file."""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data'}), 400

        data['last_saved'] = __import__('datetime').datetime.now().isoformat()

        with open(MEETING_DATA_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

        return jsonify({'status': 'saved'})
    except Exception as e:
        log.error(f"Save failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/generate-full', methods=['POST'])
def generate_full():
    """Generate full meeting PPT from saved data."""
    try:
        payload = request.get_json() or {}
        slide_data = payload.get('slides', {})
        enabled = payload.get('enabled', {})

        # Merge custom slides from payload with base config
        custom_slides = payload.get('custom_slides', [])
        all_slides = list(MEETING_SLIDES)
        for cs in custom_slides:
            all_slides.append(cs)
        all_slides.sort(key=lambda s: s.get('order', 999))

        slides_config = []
        for slide_def in all_slides:
            slide_id = slide_def['id']

            # Skip disabled slides
            if enabled and not enabled.get(slide_id, True):
                continue

            template = slide_def['template']
            data = slide_data.get(slide_id, {})

            # Handle multi-card slides (each card becomes its own slide)
            if '_cards' in data:
                cards = data['_cards']
                for card_data in cards:
                    card = dict(card_data)
                    # Apply defaults
                    for field in slide_def.get('fields', []):
                        key = field['key']
                        if key not in card or not card[key]:
                            default = field.get('default', '')
                            if default:
                                card[key] = default
                    slides_config.append({'template': template, 'data': card})
                continue

            # Apply defaults from config
            for field in slide_def.get('fields', []):
                key = field['key']
                if key not in data or not data[key]:
                    default = field.get('default', '')
                    if default:
                        data[key] = default

            # Convert textarea content for text_content template
            if template == 'text_content' and 'content' in data and isinstance(data['content'], str):
                # Keep as string, the template handles splitting
                pass

            # Convert textarea items for ethics template
            if template == 'ethics' and 'items' in data and isinstance(data['items'], str):
                data['items'] = [line.strip() for line in data['items'].split('\n') if line.strip()]

            slides_config.append({'template': template, 'data': data})

        if not slides_config:
            return jsonify({'error': 'No slides to generate'}), 400

        log.info(f"Generating full meeting PPT with {len(slides_config)} slides")

        unique_id = uuid.uuid4().hex[:8]
        filename = f'BNI_Kronos_Meeting_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        build_full_presentation(slides_config, output_path)

        log.info(f"Full meeting PPT generated: {filename}")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
        })

    except Exception as e:
        log.error(f"Full generation failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    from waitress import serve
    print("BNI PPT Maker running on http://127.0.0.1:5051")
    serve(app, host='0.0.0.0', port=5051, channel_timeout=120)
