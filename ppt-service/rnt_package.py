"""Bounded, non-extracting validation for untrusted R&T presentations."""
from io import BytesIO
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile, BadZipFile, ZIP_STORED, ZIP_DEFLATED
import re
import struct
from lxml import etree

MAX_UPLOAD = 100 * 1024 * 1024
MAX_ENTRY = 128 * 1024 * 1024
MAX_EXPANDED = 512 * 1024 * 1024
MAX_XML = 8 * 1024 * 1024
P = "http://schemas.openxmlformats.org/presentationml/2006/main"
R = "http://schemas.openxmlformats.org/package/2006/relationships"
C = "http://schemas.openxmlformats.org/package/2006/content-types"


def _xml_root(xml):
    if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise ValueError("XML declarations are not allowed")
    root = etree.fromstring(xml, etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, huge_tree=False))
    if root.getroottree().docinfo.doctype:
        raise ValueError("XML document types are not allowed")
    for node in root.iter():
        if not isinstance(node.tag, str):
            continue
        if (etree.QName(node).localname.lower() in {"oleobj", "control", "controls", "ocx", "script"} or
                node.get("action", "").lower().startswith(("ppaction://program", "ppaction://ole"))):
            raise ValueError("Active presentation content is not supported")
        for attribute, value in node.attrib.items():
            local = etree.QName(attribute).localname.lower()
            if local in {"contenttype", "type"} and (_active_type(value) or value.rsplit("/", 1)[-1].lower() in {"control", "attachedtemplate"}):
                raise ValueError("Active package content is not supported")
    return root


def _active_type(value):
    return any(token in value.lower() for token in ("oleobject", "activex", "vbaproject", "vbadata", "macroenabled"))


def validate_pptx_bytes(raw: bytes) -> None:
    if len(raw) > MAX_UPLOAD or not raw.startswith(b"PK\x03\x04"):
        raise ValueError("Upload must be a real .pptx presentation, at most 100 MB")
    try:
        with ZipFile(BytesIO(raw)) as archive:
            entries = archive.infolist()
            if not entries or len(entries) > 10000:
                raise ValueError("Invalid package entry count")
            # Content types are semantic authority even when a part is renamed
            # to .bin. Bound this preliminary metadata read before XML parsing.
            metadata = archive.getinfo("[Content_Types].xml")
            if metadata.file_size > MAX_XML or metadata.file_size / max(1, metadata.compress_size) > 200:
                raise ValueError("XML entry limit exceeded")
            with archive.open(metadata) as stream:
                content_xml = stream.read(MAX_XML + 1)
            if len(content_xml) > MAX_XML:
                raise ValueError("XML entry limit exceeded")
            content_root = _xml_root(content_xml)
            xml_parts, xml_extensions = set(), set()
            for entry in content_root:
                content_type = entry.get("ContentType", "")
                if _active_type(content_type):
                    raise ValueError("Active package content type is not supported")
                if content_type.lower().endswith(("+xml", "/xml")):
                    if entry.tag == f"{{{C}}}Override":
                        xml_parts.add(unquote(entry.get("PartName", "")).lstrip("/").casefold())
                    elif entry.tag == f"{{{C}}}Default":
                        xml_extensions.add(entry.get("Extension", "").casefold())
            names, expanded, roots, targets = set(), 0, {}, []
            for info in entries:
                name = info.filename
                if (not name or name.startswith("/") or "\\" in name or ":" in name or
                        any(ord(x) < 32 for x in name) or any(x in {".", ".."} for x in name.split("/")) or
                        name.casefold() in names or info.flag_bits & 1 or
                        info.compress_type not in {ZIP_STORED, ZIP_DEFLATED} or
                        (info.external_attr >> 16) & 0o170000 == 0o120000):
                    raise ValueError("Unsafe package entry")
                names.add(name.casefold())
                offset = info.header_offset
                if offset < 0 or offset + 30 > len(raw) or raw[offset:offset+4] != b"PK\x03\x04":
                    raise ValueError("Invalid local ZIP header")
                flags, method = struct.unpack_from("<HH", raw, offset + 6)
                if flags != info.flag_bits or method != info.compress_type or flags & ~0x808:
                    raise ValueError("Ambiguous ZIP metadata")
                if not flags & 8 and struct.unpack_from("<III", raw, offset + 14) != (info.CRC, info.compress_size, info.file_size):
                    raise ValueError("ZIP sizes or CRC disagree")
                expanded += info.file_size
                if (info.file_size > MAX_ENTRY or expanded > MAX_EXPANDED or
                        info.file_size / max(1, info.compress_size) > 200):
                    raise ValueError("Package expansion limit exceeded")
                if any(name.lower().endswith(x) for x in (".exe", ".dll", ".js", ".vbs")) or any(x in name.lower() for x in ("vbaproject", "activex", "ppt/embeddings/")):
                    raise ValueError("Active package content is not supported")
                # Read through EOF in fixed chunks: validate actual size and CRC, not just declared sizes.
                actual, chunks = 0, []
                is_xml = (name.lower().endswith((".xml", ".rels")) or name == "[Content_Types].xml" or
                          name.casefold() in xml_parts or name.rsplit(".", 1)[-1].casefold() in xml_extensions)
                if is_xml and info.file_size > MAX_XML:
                    raise ValueError("XML entry limit exceeded")
                with archive.open(info) as stream:
                    while block := stream.read(65536):
                        actual += len(block)
                        if actual > min(MAX_ENTRY, info.file_size):
                            raise ValueError("Entry size mismatch")
                        if is_xml:
                            chunks.append(block)
                if actual != info.file_size:
                    raise ValueError("Entry size mismatch")
                if not is_xml:
                    continue
                xml = b"".join(chunks)
                root = _xml_root(xml)
                if name in {"[Content_Types].xml", "_rels/.rels", "ppt/presentation.xml"}:
                    roots[name] = root
                if name.endswith(".rels"):
                    if root.tag != f"{{{R}}}Relationships":
                        raise ValueError("Invalid relationships")
                    for rel in root:
                        rel_type = rel.get("Type", "")
                        if _active_type(rel_type) or rel_type.rsplit("/", 1)[-1].lower() in {"control", "attachedtemplate"}:
                            raise ValueError("Active package relationship is not supported")
                        target = unquote(rel.get("Target", ""))
                        if rel.get("TargetMode") == "External":
                            # Existing generated bundles use this reviewed sibling presentation contract.
                            bundled_pptx = rel.get("Type", "").endswith("/hyperlink") and re.fullmatch(r"\./presentations/[A-Za-z0-9_-]+\.pptx", target)
                            if not bundled_pptx and urlsplit(target).scheme not in {"https", "http", "mailto"}:
                                raise ValueError("Unsafe external relationship")
                        elif "\\" in target or target.startswith(("/", "//")) or ":" in target:
                            raise ValueError("Unsafe internal relationship")
                        else:
                            # OPC relative targets may use .., but may not escape the package root.
                            parent = PurePosixPath(name).parent.parent
                            parts = list(parent.parts) if name != "_rels/.rels" else []
                            for part in target.split("/"):
                                if part == "..":
                                    if not parts:
                                        raise ValueError("Relationship escapes package")
                                    parts.pop()
                                elif part not in {"", "."}:
                                    parts.append(part)
                            targets.append("/".join(parts).split("#", 1)[0])
            exact_names = set(archive.namelist())
            if any(target not in exact_names for target in targets):
                raise ValueError("Relationship target is missing")
            content = roots.get("[Content_Types].xml")
            rels = roots.get("_rels/.rels")
            presentation = roots.get("ppt/presentation.xml")
            if (content is None or rels is None or presentation is None or
                    content.tag != f"{{{C}}}Types" or presentation.tag != f"{{{P}}}presentation" or
                    not any(x.get("PartName") == "/ppt/presentation.xml" and x.get("ContentType") == "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml" for x in content) or
                    not any(x.get("Type", "").endswith("/officeDocument") and x.get("Target") == "ppt/presentation.xml" for x in rels)):
                raise ValueError("Presentation package parts are missing")
    except (BadZipFile, etree.XMLSyntaxError, RuntimeError, KeyError, OSError, OverflowError) as exc:
        raise ValueError("Invalid or unsafe PowerPoint package") from exc
